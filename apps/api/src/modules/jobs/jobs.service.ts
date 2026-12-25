import { BadRequestException, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { Prisma, type Job, type JobMatch } from '@prisma/client';
import {
  analyzeJdHeuristic,
  computeCareerInsights,
  computeMatch,
  type ExplainContext,
  explainMatch,
  countryName,
  JdAnalysis,
  JdAnalysisSchema,
  listCountries,
  MatchResult,
  normalizeSkills,
  REGIONS,
} from '@copilot/shared';
import {
  crawlCareerPage,
  dedupe,
  detectAtsFromUrl,
  enrichJob,
  FEED_CONNECTORS,
  feedStatus,
  fetchCompanyBoard,
  harvest,
  loadSponsorRegisters,
  type CompanyBoard,
  type EnrichedJob,
  type RawJob,
  type SponsorRegisters,
  sponsoringEmployers,
} from '@copilot/connectors';
import { createHash } from 'crypto';
import { readFile } from 'fs/promises';
import { dirname, join } from 'path';
import { feedRecords } from './feed';
import { CacheService } from '../../core/cache.service';
import { PrismaService } from '../../core/prisma.service';
import { AiService } from '../ai/ai.service';
import { prompts } from '@copilot/shared';
import { MatchingService } from '../matching/matching.service';
import { NotificationsService } from '../notifications/notifications.module';
import { cleanDeep } from '../../common/text';
import { QueueService } from '../queue/queue.module';

export interface FeedFilters {
  minScore?: number;
  remote?: boolean;
  source?: string;
  q?: string;
  saved?: boolean;
  page?: number;
  pageSize?: number;
  countries?: string[];
  includeRemote?: boolean;
  workModes?: string[];
  visa?: 'any' | 'likely' | 'sponsors' | 'exclude-no';
  relocation?: boolean;
  postedWithinDays?: number;
  sort?: 'score' | 'recent';
  level?: 'entry' | 'mid' | 'senior' | 'leadership';
  salaryMin?: number;
  salaryCurrency?: string;
  salaryListed?: boolean;
  newWithinDays?: number;
}

const ATS_SOURCES = ['GREENHOUSE', 'LEVER', 'ASHBY', 'WORKABLE', 'SMARTRECRUITERS', 'RECRUITEE', 'PERSONIO'];

/** Columns a job card needs. Descriptions stay out of list queries. */
const CARD = {
  id: true, title: true, companyName: true, location: true, workMode: true, source: true, url: true, salaryMin: true, salaryMax: true,
  salaryCurrency: true, visaSponsorship: true, visaStatus: true, visaConfidence: true, relocation: true, countries: true, remoteScope: true, postedAt: true,
  firstSeenAt: true, alsoOn: true, minYears: true, requiredSkills: true, isActive: true,
} satisfies Prisma.JobSelect;

const derived = (j: { title: string; visaStatus: string; countries: string[]; remoteScope: string | null; workMode: string | null; requiredSkills: string[]; preferredSkills: string[]; minYears?: number | null }) =>
  JSON.stringify([j.title, j.visaStatus, j.countries, j.remoteScope ?? null, j.workMode ?? null, j.requiredSkills, j.preferredSkills, j.minYears ?? null]);
const descriptionHash = (text: string) => createHash('sha256').update(text.toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex');

/** Regions whose remote roles are open to someone in any of `countries`. */
export function regionsCovering(countries: string[]): string[] {
  return Object.entries(REGIONS)
    .filter(([, r]) => r.countries.some((c) => countries.includes(c)))
    .map(([k]) => k);
}

@Injectable()
export class JobsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(JobsService.name);
  private registers: { value: SponsorRegisters; at: number } | null = null;
  private loadingRegisters: Promise<SponsorRegisters | null> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly matching: MatchingService,
    private readonly queue: QueueService,
    private readonly cache: CacheService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Official UK/NL sponsor registers, refreshed at most daily per process. */
  private async sponsorRegisters(): Promise<SponsorRegisters | null> {
    // Imported jobs already carry their register evidence, and the registers are too large for a small host.
    if (process.env.JOB_SOURCES_MODE === 'mock' || process.env.JOB_FEED_URL) return null;
    if (this.registers && Date.now() - this.registers.at < 86_400_000) return this.registers.value;
    this.loadingRegisters ??= loadSponsorRegisters((m) => this.logger.warn(m))
      .then((value) => {
        this.registers = { value, at: Date.now() };
        return value;
      })
      .catch((e: Error) => {
        this.logger.warn(`Sponsor registers unavailable: ${e.message}`);
        return this.registers?.value ?? null;
      })
      .finally(() => (this.loadingRegisters = null));
    return this.loadingRegisters;
  }

  /** For user requests: the registers are a large download, so use what is loaded and refresh in the background. */
  private sponsorRegistersNow(): SponsorRegisters | null {
    void this.sponsorRegisters();
    return this.registers?.value ?? null;
  }

  onApplicationBootstrap() {
    void this.sponsorRegisters();
  }

  /* ------------------------------------------------------------------ */
  /* Ingestion                                                           */
  /* ------------------------------------------------------------------ */

  private toData(j: EnrichedJob) {
    return cleanDeep({
      url: j.url,
      applyUrl: j.applyUrl ?? null,
      title: j.title.slice(0, 300),
      companyName: j.company.slice(0, 200),
      location: j.location?.slice(0, 300) ?? null,
      country: j.countries[0] ?? null,
      countries: j.countries,
      regions: j.regions,
      remoteScope: j.remoteScope,
      workMode: j.workMode,
      employmentType: j.employmentType ?? null,
      department: j.department ?? null,
      salaryMin: j.salaryMin ? Math.round(j.salaryMin) : null,
      salaryMax: j.salaryMax ? Math.round(j.salaryMax) : null,
      salaryCurrency: j.salaryCurrency ?? null,
      visaStatus: j.visa.status,
      visaConfidence: j.visa.confidence,
      visaTypes: j.visa.visaTypes,
      visaEvidence: j.visa.evidence,
      sponsorRegister: j.visa.sponsorRegister,
      visaSponsorship: j.visa.status === 'SPONSORS' ? true : j.visa.status === 'NO_SPONSORSHIP' ? false : null,
      relocation: j.visa.relocation,
      ats: j.ats ?? null,
      fingerprint: j.fingerprint,
      alsoOn: j.alsoOn?.length ? (j.alsoOn as unknown as Prisma.InputJsonValue) : undefined,
      description: j.description.slice(0, 30_000),
      descriptionHash: descriptionHash(j.description),
      // Heuristic analysis is stored immediately; the LLM pass (when configured) refines it.
      analysis: j.analysis as unknown as Prisma.InputJsonValue,
      requiredSkills: j.analysis.requiredSkills,
      preferredSkills: j.analysis.preferredSkills,
      minYears: j.analysis.minYearsExperience ?? null,
      postedAt: j.postedAt ? new Date(j.postedAt) : null,
      isActive: true,
      fetchedAt: new Date(),
    });
  }

  /**
   * Stores public jobs in batches. Known postings are refreshed, the same role from another site is
   * merged into the existing listing, and new ones are inserted. Returns created ids.
   */
  async ingest(jobs: EnrichedJob[]): Promise<{ created: string[]; updated: number; skipped: number }> {
    const created: string[] = [];
    let updated = 0;
    const usable = dedupe(jobs).filter((j) => j.title && /^https?:/i.test(j.url) && j.description.length >= 80);
    let skipped = jobs.length - usable.length;
    for (let i = 0; i < usable.length; i += 500) {
      const chunk = usable.slice(i, i + 500);
      const key = (j: { source: string; externalId: string }) => `${j.source}|${j.externalId}`;
      const known = new Map(
        (
          await this.prisma.job.findMany({
            where: { ownerId: null, externalId: { in: chunk.map((j) => j.externalId) } },
            select: { id: true, source: true, externalId: true, descriptionHash: true, title: true, visaStatus: true, countries: true, remoteScope: true, workMode: true, requiredSkills: true, preferredSkills: true, minYears: true },
          })
        ).map((j) => [key(j), j]),
      );
      const now = new Date();
      const unchanged: string[] = [];
      const changed: Array<[string, EnrichedJob]> = [];
      const fresh: EnrichedJob[] = [];
      for (const j of chunk) {
        const e = known.get(key(j));
        if (!e) fresh.push(j);
        // Compares what we derived as well as the text, so better parsing rules also reach stored jobs.
        else if (e.descriptionHash === descriptionHash(j.description) && derived(e) === derived({ title: j.title, visaStatus: j.visa.status, countries: j.countries, remoteScope: j.remoteScope, workMode: j.workMode, requiredSkills: j.analysis.requiredSkills, preferredSkills: j.analysis.preferredSkills, minYears: j.analysis.minYearsExperience })) unchanged.push(e.id);
        else changed.push([e.id, j]);
      }
      for (let k = 0; k < changed.length; k += 20) await Promise.all(changed.slice(k, k + 20).map(([id, j]) => this.prisma.job.update({ where: { id }, data: this.toData(j) })));
      updated += changed.length;
      if (unchanged.length) {
        await this.prisma.job.updateMany({ where: { id: { in: unchanged } }, data: { isActive: true, fetchedAt: now } });
        updated += unchanged.length;
      }

      const dups = new Map(
        (
          await this.prisma.job.findMany({
            where: { ownerId: null, isActive: true, fingerprint: { in: fresh.map((j) => j.fingerprint) } },
            select: { id: true, fingerprint: true, alsoOn: true, source: true },
          })
        ).map((d) => [d.fingerprint, d]),
      );
      const insert: EnrichedJob[] = [];
      for (const j of fresh) {
        const dup = dups.get(j.fingerprint);
        if (!dup) {
          insert.push(j);
          continue;
        }
        const also = (dup.alsoOn as Array<{ source: string; url: string }> | null) ?? [];
        if (dup.source !== j.source && !also.some((a) => a.source === j.source)) {
          await this.prisma.job.update({ where: { id: dup.id }, data: { alsoOn: [...also, { source: j.source, url: j.url }] } });
        }
        skipped++;
      }
      if (insert.length) {
        const rows = await this.prisma.job.createManyAndReturn({
          data: insert.map((j) => ({ source: j.source, externalId: j.externalId, ...this.toData(j) })),
          skipDuplicates: true,
          select: { id: true },
        });
        created.push(...rows.map((r) => r.id));
      }
    }
    if (created.length) await this.cache.del('jobs:countries', 'jobs:sources');
    return { created, updated, skipped };
  }

  /**
   * Stores jobs a user pasted or imported. They are visible only to that user: page content and pasted
   * text are unverified, so they must never reach other people's recommendations.
   */
  private async ingestOwned(userId: string, jobs: EnrichedJob[]): Promise<string[]> {
    const ids: string[] = [];
    for (const j of jobs.slice(0, 200)) {
      const listed = await this.prisma.job.findFirst({ where: { ownerId: null, isActive: true, source: j.source, externalId: j.externalId }, select: { id: true } });
      if (listed) {
        ids.push(listed.id);
        continue;
      }
      const externalId = `${userId}:${j.externalId}`;
      const data = { ...this.toData(j), ownerId: userId };
      const row = await this.prisma.job.upsert({
        where: { source_externalId: { source: j.source, externalId } },
        update: data,
        create: { source: j.source, externalId, ...data },
        select: { id: true },
      });
      ids.push(row.id);
    }
    return ids;
  }

  /** Global discovery run: every company board + every enabled feed. Scheduled by the worker. */
  async harvestAll() {
    if (process.env.JOB_FEED_URL) return this.importFeed(process.env.JOB_FEED_URL);
    const startedAt = new Date();
    await this.ensureCompanies();
    const companies = await this.prisma.company.findMany({ where: { atsType: { not: null }, atsBoardId: { not: null } } });
    const boards: CompanyBoard[] = companies.map((c) => ({ name: c.name, ats: c.atsType as CompanyBoard['ats'], slug: c.atsBoardId!, website: c.website }));
    const result = await harvest({ boards, registers: await this.sponsorRegisters(), log: (m) => this.logger.log(m) });
    const { created, updated } = await this.ingest(result.jobs);

    const closed = await this.closeMissing();

    const perCompany = new Map<string, number>();
    for (const j of result.jobs) perCompany.set(j.company, (perCompany.get(j.company) ?? 0) + 1);
    for (let i = 0; i < companies.length; i += 200) {
      await this.prisma.$transaction(
        companies.slice(i, i + 200).map((c) => this.prisma.company.update({ where: { id: c.id }, data: { lastFetchedAt: new Date(), openJobs: perCompany.get(c.name) ?? 0 } })),
      );
    }
    await this.matchCreated(created.length, startedAt);
    return { stats: result.stats, created: created.length, updated, closed, total: result.jobs.length };
  }

  /**
   * Imports the job data that the GitHub workflow collects and publishes. Records are streamed in small
   * batches so memory stays flat, and a version already imported is not downloaded again.
   */
  async importFeed(base: string) {
    const startedAt = new Date();
    const url = base.replace(/\/+$/, '');
    const res = await fetch(`${url}/meta.json`, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`Job feed answered ${res.status}`);
    const version = String(((await res.json()) as { generatedAt: string }).generatedAt);
    if ((await this.cache.getJson<string>('jobs:feed-version')) === version) return { version, unchanged: true };

    const sum = { created: 0, updated: 0, skipped: 0 };
    const store = async (batch: EnrichedJob[]) => {
      const r = await this.ingest(batch);
      sum.created += r.created.length;
      sum.updated += r.updated;
      sum.skipped += r.skipped;
    };
    let batch: EnrichedJob[] = [];
    for await (const job of feedRecords<EnrichedJob>(`${url}/feed.ndjson.gz`)) {
      batch.push(job);
      if (batch.length === 250) {
        await store(batch);
        batch = [];
      }
    }
    if (batch.length) await store(batch);
    if (!sum.created && !sum.updated) throw new Error('Job feed held no usable jobs');

    const closed = await this.closeMissing();
    await this.matchCreated(sum.created, startedAt);
    await this.cache.setJson('jobs:feed-version', version, 30 * 86_400);
    await this.cache.del('jobs:countries', 'jobs:sources');
    this.logger.log(`Job feed ${version}: ${sum.created} new, ${sum.updated} known, ${closed} closed`);
    return { version, ...sum, closed };
  }

  /**
   * Company boards list every open role, so a role missing for two days is closed. Feeds only carry
   * their newest postings, so those expire by age instead.
   */
  private async closeMissing(): Promise<number> {
    const day = 86_400_000;
    const { count } = await this.prisma.job.updateMany({
      where: {
        isActive: true,
        ownerId: null,
        OR: [
          { source: { in: ATS_SOURCES }, fetchedAt: { lt: new Date(Date.now() - 2 * day) } },
          { source: { notIn: ATS_SOURCES }, fetchedAt: { lt: new Date(Date.now() - 21 * day) } },
        ],
      },
      data: { isActive: false },
    });
    if (count) await this.cache.del('jobs:countries', 'jobs:sources');
    return count;
  }

  /** New jobs reach every profile. A first import is too many to hold at once, so users are re-scored page by page. */
  private async matchCreated(count: number, since: Date) {
    if (!count) return;
    if (count <= 3000) {
      await this.queue.matchNewJobs(since);
      return;
    }
    const profiles = await this.prisma.candidateProfile.findMany({ where: { activeResumeId: { not: null } }, select: { userId: true } });
    for (const { userId } of profiles) await this.queue.rematchUser(userId);
  }

  /** First run on an empty database: load the verified board list that ships with the connectors package. */
  async ensureCompanies() {
    if (process.env.JOB_SOURCES_MODE === 'mock' || (await this.prisma.company.count({ where: { atsType: { not: null } } }))) return;
    const file = join(dirname(require.resolve('@copilot/connectors/package.json')), 'data', 'companies.json');
    const { boards } = JSON.parse(await readFile(file, 'utf8')) as { boards: Array<CompanyBoard & { openJobs?: number }> };
    const { synced } = await this.syncCompanies(boards);
    this.logger.log(`Loaded ${synced} verified company boards`);
  }

  /** Upserts verified boards (from packages/connectors/data/companies.json or the discovery CLI). */
  async syncCompanies(boards: Array<CompanyBoard & { openJobs?: number }>) {
    let n = 0;
    for (const b of boards) {
      const slug = `${b.ats}-${b.slug}`.toLowerCase();
      await this.prisma.company.upsert({
        where: { slug },
        update: { name: b.name, website: b.website ?? undefined, openJobs: b.openJobs ?? undefined },
        create: { slug, name: b.name, website: b.website ?? null, atsType: b.ats, atsBoardId: b.slug, origin: b.origin ?? 'curated', openJobs: b.openJobs ?? null },
      });
      n++;
    }
    return { synced: n };
  }

  /** Queries the keyed aggregators (only those the operator configured) with one user's roles and countries. */
  async searchForUser(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { profile: true, preferences: true } });
    if (!user?.profile?.skills.length) return { created: 0 };
    const prefs = user.preferences;
    const keywords = (prefs?.titles.length ? prefs.titles : user.profile.primaryRoles).slice(0, 3);
    const keyed = FEED_CONNECTORS.filter((c) => c.requires?.length && c.enabled(process.env));
    if (!keyed.length) return { created: 0 };
    const startedAt = new Date();
    const registers = await this.sponsorRegisters();
    let created = 0;
    for (const c of keyed) {
      try {
        const raw = await c.fetchAll(process.env, { keywords: keywords.length ? keywords : undefined, countries: prefs?.countries.length ? prefs.countries : undefined });
        created += (await this.ingest(raw.map((r) => enrichJob(r, registers)))).created.length;
      } catch (e) {
        this.logger.warn(`${c.source} search failed for ${userId}: ${(e as Error).message}`);
      }
    }
    if (created) await this.queue.matchNewJobs(startedAt);
    await this.prisma.savedSearch.updateMany({ where: { userId }, data: { lastRunAt: new Date() } });
    return { created };
  }

  async rematch(userId: string) {
    const stored = await this.matching.rematchUser(userId);
    await this.cache.del(`dash:${userId}`);
    return { stored };
  }

  /** After a harvest: score new jobs for everyone, then send one summary per user instead of one alert per job. */
  async matchNew(since: Date) {
    const byUser = await this.matching.matchNewJobs(since);
    for (const [userId, matches] of byUser) {
      const prefs = await this.prisma.jobPreference.findUnique({ where: { userId } });
      const good = matches.filter((m) => m.score >= (prefs?.minMatchScore ?? 60));
      await this.cache.del(`dash:${userId}`);
      if (!good.length) continue;
      const best = await this.prisma.job.findUnique({ where: { id: good[0].jobId }, select: { title: true, companyName: true } });
      await this.notifications.notify(
        userId,
        'NEW_MATCHES',
        good.length === 1 ? '1 new job matches you' : `${good.length} new jobs match you`,
        best ? `Best: ${best.title} at ${best.companyName} (${good[0].score}%)` : '',
        { jobId: good[0].jobId, count: good.length, score: good[0].score },
      );
      if (prefs?.autoGenerateDocs) for (const m of good.slice(0, 3)) await this.queue.autoDocs(userId, m.jobId);
    }
    return { users: byUser.size };
  }

  /* ------------------------------------------------------------------ */
  /* Analysis                                                            */
  /* ------------------------------------------------------------------ */

  /** LLM analysis when a provider is configured; deterministic analyzer otherwise or on failure. */
  async analyzeText(description: string, title?: string, company?: string, userId?: string): Promise<JdAnalysis> {
    if (this.ai.isConfigured()) {
      try {
        const { data } = await this.ai.generateJson(JdAnalysisSchema, prompts.analyzeJd(description, title, company), {
          feature: 'jd.analyze',
          userId,
          system: !userId,
          temperature: 0,
        });
        return { ...data, requiredSkills: normalizeSkills(data.requiredSkills), preferredSkills: normalizeSkills(data.preferredSkills) };
      } catch (e) {
        this.logger.warn(`LLM JD analysis failed, using heuristic analyzer: ${(e as Error).message}`);
      }
    }
    return analyzeJdHeuristic(description, title);
  }

  /** A job this user may see: public, or imported by them. Anything else is "not found". */
  async visibleJob(userId: string, jobId: string): Promise<Job> {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, OR: [{ ownerId: null }, { ownerId: userId }] } });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }

  /**
   * Jobs get the free rule-based analysis at ingest. The LLM pass runs only when a user asks for
   * documents for a job, and its result is stored on the job so it is paid for once.
   */
  async ensureAnalysis(userId: string, jobId: string): Promise<Job> {
    const job = await this.visibleJob(userId, jobId);
    const llmDone = (job.analysis as { _llm?: boolean } | null)?._llm;
    if (job.analysis && (llmDone || !this.ai.isConfigured())) return job;
    const analysis = await this.analyzeText(job.description, job.title, job.companyName);
    const [embedding] = await this.ai.embed([`${job.title}\n${job.description.slice(0, 8000)}`]);
    return this.prisma.job.update({
      where: { id: jobId },
      data: {
        analysis: { ...analysis, _llm: this.ai.isConfigured() } as unknown as Prisma.InputJsonValue,
        requiredSkills: analysis.requiredSkills,
        preferredSkills: analysis.preferredSkills,
        minYears: analysis.minYearsExperience ?? null,
        workMode: job.workMode ?? analysis.workMode ?? null,
        embedding: embedding ?? [],
      },
    });
  }

  /* ------------------------------------------------------------------ */
  /* User-facing                                                         */
  /* ------------------------------------------------------------------ */

  async importForUser(userId: string, input: { url?: string; html?: string; title?: string; company?: string; location?: string; description?: string }) {
    let raw: RawJob | undefined;
    if (input.url && !input.description) {
      const page = await crawlCareerPage(input.url, process.env, input.html).catch((e) => {
        throw new BadRequestException(`Could not read that page: ${(e as Error).message}`);
      });
      raw = page.jobs.find((j) => j.url === input.url) ?? (page.jobs.length === 1 ? page.jobs[0] : undefined);
      if (!raw && page.jobs.length > 1) {
        // A whole careers page: import everything for this user, return the first.
        const ids = await this.ingestOwned(userId, page.jobs.map((j) => enrichJob(j, null)));
        for (const id of ids) await this.matching.matchJobForUser(userId, id);
        return { jobId: ids[0], imported: ids.length, match: null };
      }
      if (!raw) {
        throw new BadRequestException('This page needs sign-in or hides its job data. Paste the job description text instead.');
      }
    } else if (input.description) {
      raw = {
        source: 'MANUAL',
        externalId: descriptionHash(input.description).slice(0, 24),
        url: input.url || `manual://${descriptionHash(input.description).slice(0, 12)}`,
        title: input.title ?? 'Untitled role',
        company: input.company ?? 'Unknown company',
        location: input.location ?? null,
        description: input.description,
        postedAt: new Date().toISOString(),
      };
    }
    if (!raw) throw new BadRequestException('Provide a job URL or paste the description');
    if (input.title) raw.title = input.title;
    if (input.company) raw.company = input.company;

    const enriched = enrichJob(raw, this.sponsorRegistersNow());
    const [jobId] = await this.ingestOwned(userId, [enriched]);
    const match = await this.matching.matchJobForUser(userId, jobId);
    return { jobId, imported: 1, match };
  }

  async analyzeForUser(userId: string, description: string, title?: string, company?: string): Promise<{ analysis: JdAnalysis; match: MatchResult; visa: ReturnType<typeof enrichJob>['visa'] }> {
    const analysis = await this.analyzeText(description, title, company, userId);
    const [embedding] = await this.ai.embed([`${title ?? ''}\n${description.slice(0, 8000)}`]);
    const match = await this.matching.matchAnalysis(userId, analysis, embedding);
    const visa = enrichJob({ source: 'MANUAL', externalId: 'x', url: 'manual://x', title: title ?? '', company: company ?? '', location: null, description, postedAt: null }, this.sponsorRegistersNow()).visa;
    return { analysis, match, visa };
  }

  private jobWhere(userId: string, f: FeedFilters): Prisma.JobWhereInput {
    const and: Prisma.JobWhereInput[] = [{ OR: [{ ownerId: null }, { ownerId: userId }] }];
    if (f.countries?.length) {
      const or: Prisma.JobWhereInput[] = [{ countries: { hasSome: f.countries } }];
      if (f.includeRemote !== false) {
        // Remote jobs that do not say where are shown too; the card says so.
        or.push({ remoteScope: 'GLOBAL' }, { workMode: 'REMOTE', remoteScope: null, countries: { isEmpty: true } }, { AND: [{ remoteScope: 'REGION' }, { regions: { hasSome: regionsCovering(f.countries) } }] });
      }
      and.push({ OR: or });
    }
    if (f.remote) and.push({ workMode: 'REMOTE' });
    if (f.workModes?.length) and.push({ workMode: { in: f.workModes as Array<'REMOTE' | 'HYBRID' | 'ONSITE'> } });
    if (f.visa === 'sponsors') and.push({ visaStatus: 'SPONSORS' });
    if (f.visa === 'likely') and.push({ visaStatus: { in: ['SPONSORS', 'LIKELY'] } });
    if (f.visa === 'exclude-no') and.push({ visaStatus: { not: 'NO_SPONSORSHIP' } });
    if (f.relocation) and.push({ relocation: true });
    if (f.source) and.push({ source: f.source });
    if (f.postedWithinDays) and.push({ OR: [{ postedAt: { gte: new Date(Date.now() - f.postedWithinDays * 86_400_000) } }, { postedAt: null }] });
    if (f.newWithinDays) and.push({ firstSeenAt: { gte: new Date(Date.now() - f.newWithinDays * 86_400_000) } });
    if (f.level === 'entry') and.push({ OR: [{ minYears: { lte: 2 } }, { AND: [{ minYears: null }, { title: { contains: 'junior', mode: 'insensitive' } }] }] });
    if (f.level === 'mid') and.push({ OR: [{ minYears: { gte: 2, lte: 5 } }, { minYears: null }] });
    if (f.level === 'senior') and.push({ OR: [{ minYears: { gte: 5 } }, { AND: [{ minYears: null }, { title: { contains: 'senior', mode: 'insensitive' } }] }] });
    if (f.level === 'leadership') and.push({ OR: ['head', 'director', 'manager', 'lead'].map((w) => ({ title: { contains: w, mode: 'insensitive' as const } })) });
    if (f.salaryMin) and.push({ salaryCurrency: f.salaryCurrency ?? 'USD', OR: [{ salaryMax: { gte: f.salaryMin } }, { AND: [{ salaryMax: null }, { salaryMin: { gte: f.salaryMin } }] }] });
    else if (f.salaryListed) and.push({ OR: [{ salaryMin: { not: null } }, { salaryMax: { not: null } }] });
    if (f.q) and.push({ OR: [{ title: { contains: f.q, mode: 'insensitive' } }, { companyName: { contains: f.q, mode: 'insensitive' } }] });
    return { isActive: true, AND: and };
  }

  async feed(userId: string, f: FeedFilters) {
    const page = Math.max(1, f.page ?? 1);
    const pageSize = Math.min(50, f.pageSize ?? 20);
    const paging = { skip: (page - 1) * pageSize, take: pageSize };
    const jobWhere = this.jobWhere(userId, f);
    const [profile, prefs, matching] = await Promise.all([
      this.prisma.candidateProfile.findUnique({ where: { userId }, select: { totalYearsExp: true, skills: true } }),
      this.prisma.jobPreference.findUnique({ where: { userId }, select: { countries: true, authorizedCountries: true } }),
      this.queue.rematchPending(userId),
    ]);
    const hasProfile = !!profile?.skills.length;
    const ctx = { targetCountries: prefs?.countries ?? [], authorizedCountries: prefs?.authorizedCountries ?? [], totalYearsExp: profile?.totalYearsExp ?? 0 };

    const matchWhere: Prisma.JobMatchWhereInput = {
      userId,
      dismissed: false,
      // Saved jobs stay listed after the posting closes, so people do not lose track of them.
      ...(f.saved ? { saved: true, job: { ...jobWhere, isActive: undefined } } : { score: { gte: f.minScore ?? 0 }, job: jobWhere }),
    };
    if (hasProfile || f.saved) {
      const [items, total] = await this.prisma.$transaction([
        this.prisma.jobMatch.findMany({
          where: matchWhere,
          orderBy: f.sort === 'recent' ? [{ job: { postedAt: { sort: 'desc', nulls: 'last' } } }, { id: 'asc' }] : [{ score: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
          ...paging,
          include: { job: { select: CARD } },
        }),
        this.prisma.jobMatch.count({ where: matchWhere }),
      ]);
      // A search that matches nothing ranked still looks through the whole index below.
      if (total || f.saved || !f.q || f.minScore) {
        return { items: items.map((m) => this.card(m, m.job, ctx)), total, page, pageSize, hasProfile, matching };
      }
    }

    const where: Prisma.JobWhereInput = { ...jobWhere, NOT: { matches: { some: { userId, dismissed: true } } } };
    const [jobs, total] = await this.prisma.$transaction([
      this.prisma.job.findMany({ where, orderBy: [{ postedAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }], ...paging, select: { ...CARD, matches: { where: { userId } } } }),
      this.prisma.job.count({ where }),
    ]);
    return { items: jobs.map(({ matches, ...job }) => this.card(matches[0], job, ctx)), total, page, pageSize, hasProfile, matching };
  }

  /** One feed row. Jobs without a stored match (no resume yet, or a weak fit) have a null score. */
  private card(m: JobMatch | undefined, j: Prisma.JobGetPayload<{ select: typeof CARD }>, ctx: ExplainContext) {
    const { alsoOn, requiredSkills, ...job } = j;
    const scored = !!m && Object.keys(m.breakdown as object).length > 0;
    const result: MatchResult = {
      score: m?.score ?? 0,
      atsScore: m?.atsScore ?? 0,
      breakdown: (m?.breakdown ?? {}) as MatchResult['breakdown'],
      matchedSkills: m?.matchedSkills ?? [],
      missingRequiredSkills: [],
      missingPreferredSkills: [],
      matchedKeywords: [],
      missingKeywords: m?.missingKeywords ?? [],
      recommendations: m?.recommendations ?? [],
    };
    return {
      id: m?.id ?? job.id,
      score: scored ? result.score : null,
      atsScore: scored ? result.atsScore : null,
      breakdown: result.breakdown,
      matchedSkills: result.matchedSkills,
      missingSkills: m?.missingSkills ?? [],
      missingKeywords: result.missingKeywords,
      recommendations: result.recommendations,
      saved: m?.saved ?? false,
      reasons: scored
        ? explainMatch(result, { ...job, requiredSkills, remoteScope: job.remoteScope as 'GLOBAL' | 'REGION' | 'COUNTRY' | null, visaStatus: job.visaStatus as 'SPONSORS' }, ctx)
        : [],
      job: { ...job, alsoOnCount: Array.isArray(alsoOn) ? alsoOn.length : 0 },
    };
  }

  /** Career Insights: market view over the jobs relevant to this user (same computation as the browser edition). */
  async careerInsights(userId: string, countries?: string[]) {
    const prefs = await this.prisma.jobPreference.findUnique({ where: { userId } });
    const scope = countries ?? prefs?.countries ?? [];
    const candidate = await this.matching.candidateFeatures(userId);
    const where: Prisma.JobWhereInput = { isActive: true, ownerId: null, requiredSkills: { hasSome: candidate.skills } };
    if (scope.length) where.OR = [{ countries: { hasSome: scope } }, { remoteScope: 'GLOBAL' }, { AND: [{ remoteScope: 'REGION' }, { regions: { hasSome: regionsCovering(scope) } }] }];
    const jobs = await this.prisma.job.findMany({ where, take: 5000, orderBy: { postedAt: { sort: 'desc', nulls: 'last' } }, omit: { description: true } });
    const rows = jobs.map((j) => ({
      title: j.title,
      company: j.companyName,
      countries: j.countries,
      workMode: j.workMode,
      remoteScope: j.remoteScope as 'GLOBAL' | 'REGION' | 'COUNTRY' | null,
      visaStatus: j.visaStatus as 'SPONSORS' | 'LIKELY' | 'UNKNOWN' | 'NO_SPONSORSHIP',
      relocation: j.relocation,
      requiredSkills: j.requiredSkills,
      preferredSkills: j.preferredSkills,
      salaryMin: j.salaryMin,
      salaryMax: j.salaryMax,
      salaryCurrency: j.salaryCurrency,
      postedAt: j.postedAt?.toISOString() ?? null,
      minYears: j.minYears,
      score: computeMatch(candidate, this.matching.jobFeatures(j)).score,
    }));
    return { ...computeCareerInsights(rows, candidate.skills), countriesFilter: scope };
  }

  /** Country facets from live data plus the full ISO list for the selector. */
  sponsors() {
    return this.cache.wrap('jobs:sponsors', 600, async () => {
      const rows = await this.prisma.job.findMany({
        where: { isActive: true, ownerId: null, visaStatus: 'SPONSORS' },
        select: { companyName: true, visaStatus: true, visaEvidence: true, countries: true, relocation: true },
      });
      const { generatedAt } = await this.sourcesStatus();
      return sponsoringEmployers(rows.map((r) => ({ company: r.companyName, status: r.visaStatus, evidence: r.visaEvidence, countries: r.countries, relocation: r.relocation })), generatedAt ? String(generatedAt) : null);
    });
  }

  countries() {
    return this.cache.wrap('jobs:countries', 600, async () => {
      const rows = await this.prisma.$queryRaw<Array<{ code: string; count: bigint }>>`
        SELECT c AS code, COUNT(*)::bigint AS count FROM "Job", unnest("countries") AS c
        WHERE "isActive" = true AND "ownerId" IS NULL GROUP BY c ORDER BY count DESC`;
      return {
        withJobs: rows.map((r) => ({ code: r.code, name: countryName(r.code), count: Number(r.count) })),
        all: listCountries(),
      };
    });
  }

  async getForUser(userId: string, jobId: string) {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, OR: [{ ownerId: null }, { ownerId: userId }] }, include: { company: { select: { name: true, website: true, atsType: true } } } });
    if (!job) throw new NotFoundException('Job not found');
    const { embedding: _e, descriptionHash: _h, ownerId, ...rest } = job;
    let match = await this.prisma.jobMatch.findUnique({ where: { userId_jobId: { userId, jobId } } });
    if (!match || !Object.keys(match.breakdown as object).length) {
      const profile = await this.prisma.candidateProfile.findUnique({ where: { userId }, select: { skills: true } });
      if (profile?.skills.length) {
        await this.matching.matchJobForUser(userId, jobId);
        match = await this.prisma.jobMatch.findUnique({ where: { userId_jobId: { userId, jobId } } });
      }
    }
    const application = await this.prisma.application.findFirst({ where: { userId, jobId }, select: { id: true, status: true } });
    const documents = await this.prisma.generatedDocument.findMany({
      where: { userId, jobId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, type: true, version: true, createdAt: true, atsScoreBefore: true, atsScoreAfter: true },
    });
    return { job: { ...rest, imported: !!ownerId }, match: match && Object.keys(match.breakdown as object).length ? match : match && { ...match, score: null, atsScore: null }, documents, application, insights: await this.insights(job) };
  }

  /** Recruiter / company insights computed from our own job index. */
  async insights(job: Pick<Job, 'companyName' | 'postedAt' | 'sponsorRegister' | 'ats'>) {
    const since30 = new Date(Date.now() - 30 * 86_400_000);
    const [open, recent, sponsoring, countries] = await Promise.all([
      this.prisma.job.count({ where: { companyName: job.companyName, ownerId: null, isActive: true } }),
      this.prisma.job.count({ where: { companyName: job.companyName, ownerId: null, isActive: true, postedAt: { gte: since30 } } }),
      this.prisma.job.count({ where: { companyName: job.companyName, ownerId: null, isActive: true, visaStatus: { in: ['SPONSORS', 'LIKELY'] } } }),
      this.prisma.$queryRaw<Array<{ code: string }>>`SELECT DISTINCT unnest("countries") AS code FROM "Job" WHERE "companyName" = ${job.companyName} AND "ownerId" IS NULL AND "isActive" = true LIMIT 20`,
    ]);
    const ageDays = job.postedAt ? Math.floor((Date.now() - job.postedAt.getTime()) / 86_400_000) : null;
    return {
      openRoles: open,
      postedLast30Days: recent,
      sponsoringRoles: sponsoring,
      hiringCountries: countries.map((c) => ({ code: c.code, name: countryName(c.code) })),
      sponsorRegister: job.sponsorRegister,
      ats: job.ats,
      postingAgeDays: ageDays,
      tips: [
        ageDays != null && ageDays <= 7 ? 'Fresh posting: applying in the first week noticeably improves response rates.' : null,
        ageDays != null && ageDays > 30 ? 'Posted over a month ago; it may be close to filled. Reach out to a recruiter directly.' : null,
        recent >= 5 ? `${job.companyName} posted ${recent} roles in 30 days: an actively growing team.` : null,
        job.sponsorRegister ? `${job.companyName} holds an active sponsor licence (${job.sponsorRegister}).` : null,
      ].filter(Boolean),
    };
  }

  async setFlags(userId: string, jobId: string, flags: { saved?: boolean; dismissed?: boolean }) {
    await this.visibleJob(userId, jobId);
    const row = await this.prisma.jobMatch.upsert({
      where: { userId_jobId: { userId, jobId } },
      update: flags,
      // Saved before a resume exists: an empty breakdown means "not scored yet".
      create: { userId, jobId, score: 0, atsScore: 0, breakdown: {}, ...flags },
    });
    await this.cache.del(`dash:${userId}`);
    return { saved: row.saved, dismissed: row.dismissed };
  }

  async addCareerPage(userId: string, url: string) {
    const detected = detectAtsFromUrl(url);
    if (!detected) {
      const page = await crawlCareerPage(url).catch(() => null);
      if (!page?.jobs.length) return { supported: false, message: 'No public job data found on that page. Paste individual job URLs instead.' };
      const ids = await this.ingestOwned(userId, page.jobs.map((j) => enrichJob(j, null)));
      for (const id of ids) await this.matching.matchJobForUser(userId, id);
      return { supported: true, method: page.method, jobsFound: page.jobs.length, created: ids.length };
    }
    const slug = `${detected.ats}-${detected.slug}`.toLowerCase();
    // The board is shared with everyone, so its name comes from the board address, never from the user.
    const name = detected.slug.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());
    const raw = await fetchCompanyBoard({ name, ats: detected.ats, slug: detected.slug }).catch(() => {
      throw new BadRequestException('That job board does not exist or is not public.');
    });
    const company = await this.prisma.company.upsert({
      where: { slug },
      update: {},
      create: { slug, name, careersUrl: url, atsType: detected.ats, atsBoardId: detected.slug, origin: 'user' },
    });
    const startedAt = new Date();
    const { created } = await this.ingest(raw.map((j) => enrichJob({ ...j, company: company.name }, null)));
    if (created.length) await this.queue.matchNewJobs(startedAt);
    return { supported: true, method: 'ats-api', companyId: company.id, jobsFound: raw.length, created: created.length };
  }

  /** Live source health: what is enabled and how many open jobs each source currently contributes. */
  async sourcesStatus() {
    const index = await this.cache.wrap('jobs:sources', 600, async () => {
      const [bySource, companies, latest] = await Promise.all([
        this.prisma.job.groupBy({ by: ['source'], where: { isActive: true, ownerId: null }, _count: true }),
        this.prisma.job.groupBy({ by: ['companyName'], where: { isActive: true, ownerId: null } }),
        this.prisma.job.aggregate({ where: { ownerId: null }, _max: { fetchedAt: true } }),
      ]);
      return {
        generatedAt: latest._max.fetchedAt?.toISOString(),
        totalJobs: bySource.reduce((n, s) => n + s._count, 0),
        companies: companies.length,
        sources: bySource.map((s) => ({ source: s.source, ok: true, jobs: s._count })),
      };
    });
    return { ...index, feeds: feedStatus(process.env) };
  }

}
