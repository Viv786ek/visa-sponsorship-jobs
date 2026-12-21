import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { reportError } from '../common/error-report';
import { PrismaService } from '../core/prisma.service';
import { ApplicationsService } from '../modules/applications/applications.service';
import { DocumentsService } from '../modules/documents/documents.service';
import { JobsService } from '../modules/jobs/jobs.service';
import { NotificationsService } from '../modules/notifications/notifications.module';
import { JOBS, QUEUES } from '../modules/queue/queue.constants';
import { QueueService } from '../modules/queue/queue.module';
import { ResumesService } from '../modules/resumes/resumes.service';
import { DigestService } from './digest.service';

abstract class LoggingWorker extends WorkerHost {
  protected readonly logger = new Logger(this.constructor.name);

  @OnWorkerEvent('failed')
  onFailed(job: Job, err: Error) {
    this.logger.error(`${job.name}#${job.id} failed (attempt ${job.attemptsMade}): ${err.message}`);
    if (job.attemptsMade >= (job.opts.attempts ?? 1)) void reportError(`background job ${job.name}`, err);
  }
}

@Processor(QUEUES.RESUME, { concurrency: 4 })
export class ResumeProcessor extends LoggingWorker {
  constructor(private readonly resumes: ResumesService) {
    super();
  }

  async process(job: Job<{ resumeId: string }>) {
    await this.resumes.process(job.data.resumeId);
  }
}

@Processor(QUEUES.JOBS, { concurrency: 2, lockDuration: 30 * 60_000 })
export class JobSearchProcessor extends LoggingWorker {
  constructor(
    private readonly jobs: JobsService,
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
  ) {
    super();
  }

  async process(job: Job<{ userId?: string }>) {
    switch (job.name) {
      case JOBS.SEARCH_FOR_USER:
        return this.jobs.searchForUser(job.data.userId!);
      case JOBS.HARVEST_ALL:
        return this.jobs.harvestAll();
      case JOBS.SCHEDULED_SWEEP: {
        const users = await this.prisma.user.findMany({
          where: { profile: { activeResumeId: { not: null } } },
          select: { id: true },
        });
        for (const u of users) await this.queue.searchForUser(u.id);
        return { users: users.length };
      }
    }
  }
}

@Processor(QUEUES.PIPELINE, { concurrency: 3, lockDuration: 10 * 60_000 })
export class PipelineProcessor extends LoggingWorker {
  constructor(
    private readonly jobs: JobsService,
    private readonly docs: DocumentsService,
    private readonly queue: QueueService,
    private readonly notifications: NotificationsService,
  ) {
    super();
  }

  async process(job: Job<{ jobId: string; userId?: string; token?: string; since?: string }>) {
    switch (job.name) {
      case JOBS.REMATCH_USER: {
        const { userId, token } = job.data as { userId: string; token: string };
        if (await this.queue.rematchSuperseded(userId, token)) return { skipped: 'superseded' };
        const r = await this.jobs.rematch(userId);
        await this.queue.rematchDone(userId, token);
        return r;
      }
      case JOBS.MATCH_NEW_JOBS:
        return this.jobs.matchNew(new Date(job.data.since!));
      case JOBS.AUTO_DOCS: {
        const app = await this.docs.createApplicationDraft(job.data.userId!, job.data.jobId);
        await this.notifications.notify(job.data.userId!, 'DOCS_READY', `Application draft ready: ${app.role}`, `Tailored resume and cover letter for ${app.company} are ready to review.`, {
          applicationId: app.id,
          jobId: job.data.jobId,
        });
        return { applicationId: app.id };
      }
    }
  }
}

@Processor(QUEUES.NOTIFICATIONS, { concurrency: 2 })
export class NotificationsProcessor extends LoggingWorker {
  constructor(
    private readonly apps: ApplicationsService,
    private readonly prisma: PrismaService,
    private readonly digest: DigestService,
    private readonly notifications: NotificationsService,
  ) {
    super();
  }

  async process(job: Job) {
    switch (job.name) {
      case JOBS.FOLLOW_UP_SWEEP: {
        const due = await this.apps.dueFollowUps(200, { unreminded: true });
        for (const a of due) {
          await this.notifications.notify(a.userId, 'FOLLOW_UP_DUE', `Follow up with ${a.company}`, `You have not heard back about ${a.role}. A short follow-up is worth sending today.`, { applicationId: a.id });
          await this.prisma.application.update({ where: { id: a.id }, data: { followUpRemindedAt: new Date() } });
        }
        return { due: due.length };
      }
      case JOBS.INTERVIEW_REMINDERS: {
        const soon = await this.apps.interviewsToRemind();
        for (const i of soon) {
          await this.notifications.notify(i.application.userId, 'INTERVIEW_REMINDER', `Interview within 24 hours: ${i.application.company}`, `${i.round} for ${i.application.role}. Review your prep guide before you join.`, {
            applicationId: i.application.id,
            interviewId: i.id,
            scheduledAt: i.scheduledAt.toISOString(),
          });
          await this.prisma.interview.update({ where: { id: i.id }, data: { remindedAt: new Date() } });
        }
        return { reminded: soon.length };
      }
      case JOBS.DIGEST_SWEEP:
        return this.digest.run();
    }
  }
}
