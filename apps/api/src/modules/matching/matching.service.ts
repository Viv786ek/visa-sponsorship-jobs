import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Job } from '@prisma/client';
import { randomUUID } from 'crypto';
import { JdAnalysis, JdAnalysisSchema, MatchResult } from '@copilot/shared';
import { PrismaService } from '../../core/prisma.service';
import { CandidateFeatures, computeMatch, JobFeatures } from './matching.engine';

const PAGE = 500;
/** Weaker matches are noise; they are not stored. */
const MIN_STORED_SCORE = 40;
/** Descriptions are never needed for scoring and are by far the largest column. */
export type JobRow = Omit<Job, 'description'>;

@Injectable()
export class MatchingService {
  private readonly logger = new Logger(MatchingService.name);

  constructor(private readonly prisma: PrismaService) {}

  async candidateFeatures(userId: string): Promise<CandidateFeatures> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true, preferences: true },
    });
    if (!user?.profile) throw new NotFoundException('Upload a resume to build your profile first');
    const resume = user.profile.activeResumeId
      ? await this.prisma.resume.findUnique({ where: { id: user.profile.activeResumeId }, select: { rawText: true } })
      : null;
    return {
      skills: user.profile.skills,
      totalYearsExp: user.profile.totalYearsExp,
      targetTitles: [...(user.preferences?.titles ?? []), ...user.profile.primaryRoles, user.profile.headline ?? ''].filter(Boolean),
      embedding: user.profile.embedding,
      resumeText: resume?.rawText ?? '',
      preferredLocations: user.preferences?.locations ?? [],
      remoteOnly: user.preferences?.remoteOnly ?? false,
      needsVisaSponsorship: user.preferences?.needsVisaSponsorship ?? false,
      targetCountries: user.preferences?.countries ?? [],
      authorizedCountries: user.preferences?.authorizedCountries ?? [],
      openToRelocation: user.preferences?.openToRelocation ?? false,
    };
  }

  jobFeatures(job: JobRow): JobFeatures {
    const analysis = job.analysis ? JdAnalysisSchema.parse(job.analysis) : null;
    return {
      title: job.title,
      requiredSkills: job.requiredSkills,
      preferredSkills: job.preferredSkills,
      atsKeywords: analysis?.atsKeywords ?? [...job.requiredSkills, ...job.preferredSkills],
      minYears: job.minYears,
      maxYears: analysis?.maxYearsExperience ?? null,
      embedding: job.embedding,
      location: job.location,
      workMode: job.workMode,
      visaSponsorship: job.visaSponsorship,
      country: job.country,
      countries: job.countries,
      regions: job.regions,
      remoteScope: job.remoteScope as JobFeatures['remoteScope'],
      visaStatus: job.visaStatus as JobFeatures['visaStatus'],
    };
  }

  /** Ad-hoc match for the JD Analyzer (pasted JD, nothing persisted). */
  async matchAnalysis(userId: string, analysis: JdAnalysis, embedding: number[] = []): Promise<MatchResult> {
    const c = await this.candidateFeatures(userId);
    return computeMatch(c, {
      title: analysis.title ?? '',
      requiredSkills: analysis.requiredSkills,
      preferredSkills: analysis.preferredSkills,
      atsKeywords: analysis.atsKeywords,
      minYears: analysis.minYearsExperience ?? null,
      maxYears: analysis.maxYearsExperience ?? null,
      embedding,
      location: null,
      workMode: analysis.workMode ?? null,
      visaSponsorship: analysis.visaSponsorship ?? null,
      country: null,
    });
  }

  /** Scores one job for one user and stores the result whatever the score (the user asked about this job). */
  async matchJobForUser(userId: string, jobId: string): Promise<MatchResult> {
    const job = await this.prisma.job.findUniqueOrThrow({ where: { id: jobId }, omit: { description: true } });
    const result = computeMatch(await this.candidateFeatures(userId), this.jobFeatures(job));
    await this.persistMany([{ userId, jobId, r: result }]);
    return result;
  }

  /**
   * Full re-score after the profile or preferences change. Jobs are read in pages, results are written
   * in bulk, and matches that no longer qualify are removed unless the user saved or dismissed them.
   */
  async rematchUser(userId: string, limit = 10_000): Promise<number> {
    const startedAt = new Date();
    const candidate = await this.candidateFeatures(userId);
    let stored = 0;
    if (candidate.skills.length) {
      const ids = await this.prisma.job.findMany({
        where: {
          isActive: true,
          AND: [
            { OR: [{ ownerId: null }, { ownerId: userId }] },
            { OR: [{ requiredSkills: { hasSome: candidate.skills } }, { preferredSkills: { hasSome: candidate.skills } }] },
            { OR: [{ postedAt: null }, { postedAt: { gte: new Date(Date.now() - 60 * 86_400_000) } }] },
          ],
        },
        orderBy: { postedAt: { sort: 'desc', nulls: 'last' } },
        take: limit,
        select: { id: true },
      });
      for (let i = 0; i < ids.length; i += PAGE) {
        const jobs = await this.prisma.job.findMany({ where: { id: { in: ids.slice(i, i + PAGE).map((x) => x.id) } }, omit: { description: true } });
        const rows = jobs.map((j) => ({ userId, jobId: j.id, r: computeMatch(candidate, this.jobFeatures(j)) })).filter((x) => x.r.score >= MIN_STORED_SCORE);
        await this.persistMany(rows);
        stored += rows.length;
      }
    }
    await this.prisma.jobMatch.deleteMany({ where: { userId, saved: false, dismissed: false, updatedAt: { lt: startedAt } } });
    return stored;
  }

  /**
   * Fan-out after a harvest: scores every public job first seen since `since` against every profile
   * that shares a skill with it. Features are loaded once per user, not once per pair.
   */
  async matchNewJobs(since: Date): Promise<Map<string, Array<{ jobId: string; score: number }>>> {
    const out = new Map<string, Array<{ jobId: string; score: number }>>();
    const jobs: JobRow[] = [];
    for (let cursor: string | undefined; ; ) {
      const page: JobRow[] = await this.prisma.job.findMany({
        where: { isActive: true, ownerId: null, firstSeenAt: { gte: since } },
        omit: { description: true },
        orderBy: { id: 'asc' },
        take: PAGE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      jobs.push(...page);
      if (page.length < PAGE) break;
      cursor = page[page.length - 1].id;
    }
    if (!jobs.length) return out;
    const features = jobs.map((j) => ({ id: j.id, f: this.jobFeatures(j), skills: new Set([...j.requiredSkills, ...j.preferredSkills]) }));

    for (let cursor: string | undefined; ; ) {
      const profiles: Array<{ id: string; userId: string }> = await this.prisma.candidateProfile.findMany({
        where: { skills: { isEmpty: false } },
        select: { id: true, userId: true },
        orderBy: { id: 'asc' },
        take: 200,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      for (const { userId } of profiles) {
        try {
          const c = await this.candidateFeatures(userId);
          const rows = features
            .filter((j) => c.skills.some((s) => j.skills.has(s)))
            .map((j) => ({ userId, jobId: j.id, r: computeMatch(c, j.f) }))
            .filter((x) => x.r.score >= MIN_STORED_SCORE);
          await this.persistMany(rows);
          if (rows.length) out.set(userId, rows.map((x) => ({ jobId: x.jobId, score: x.r.score })).sort((a, b) => b.score - a.score));
        } catch (e) {
          this.logger.warn(`matching new jobs for ${userId} failed: ${(e as Error).message}`);
        }
      }
      if (profiles.length < 200) break;
      cursor = profiles[profiles.length - 1].id;
    }
    return out;
  }

  /** Bulk upsert. Keeps saved/dismissed flags and the original createdAt of existing rows. */
  private async persistMany(rows: Array<{ userId: string; jobId: string; r: MatchResult }>): Promise<void> {
    // Application clock, like Prisma's own updatedAt: rematchUser compares against it.
    const stamp = new Date().toISOString();
    for (let i = 0; i < rows.length; i += PAGE) {
      const payload = JSON.stringify(
        rows.slice(i, i + PAGE).map(({ userId, jobId, r }) => ({
          id: randomUUID(),
          userId,
          jobId,
          score: r.score,
          atsScore: r.atsScore,
          breakdown: r.breakdown,
          matchedSkills: r.matchedSkills,
          missingSkills: [...r.missingRequiredSkills, ...r.missingPreferredSkills],
          missingKeywords: r.missingKeywords,
          recommendations: r.recommendations,
        })),
      );
      await this.prisma.$executeRaw`
        INSERT INTO "JobMatch" ("id","userId","jobId","score","atsScore","breakdown","matchedSkills","missingSkills","missingKeywords","recommendations","updatedAt")
        SELECT x."id", x."userId", x."jobId", x."score", x."atsScore", x."breakdown", x."matchedSkills", x."missingSkills", x."missingKeywords", x."recommendations", (${stamp}::timestamptz AT TIME ZONE 'UTC')
        FROM jsonb_to_recordset(${payload}::jsonb) AS x("id" text,"userId" text,"jobId" text,"score" int,"atsScore" int,"breakdown" jsonb,"matchedSkills" text[],"missingSkills" text[],"missingKeywords" text[],"recommendations" text[])
        ON CONFLICT ("userId","jobId") DO UPDATE SET
          "score" = EXCLUDED."score", "atsScore" = EXCLUDED."atsScore", "breakdown" = EXCLUDED."breakdown", "matchedSkills" = EXCLUDED."matchedSkills",
          "missingSkills" = EXCLUDED."missingSkills", "missingKeywords" = EXCLUDED."missingKeywords", "recommendations" = EXCLUDED."recommendations", "updatedAt" = EXCLUDED."updatedAt"`;
    }
  }
}
