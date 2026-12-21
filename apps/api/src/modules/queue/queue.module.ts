import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Global, Injectable, Module } from '@nestjs/common';
import type { JobsOptions, Queue } from 'bullmq';
import { randomUUID } from 'crypto';
import { AppConfig } from '../../config/config.service';
import { CacheService } from '../../core/cache.service';
import { JOBS, QUEUES } from './queue.constants';

const DEFAULT_JOB_OPTS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 60 * 60 * 24, count: 1000 },
  removeOnFail: { age: 60 * 60 * 24 * 7 },
};

const rematchKey = (userId: string) => `rematch:${userId}`;

/** Producer facade so feature modules never touch BullMQ directly. */
@Injectable()
export class QueueService {
  constructor(
    @InjectQueue(QUEUES.RESUME) private readonly resume: Queue,
    @InjectQueue(QUEUES.JOBS) private readonly jobs: Queue,
    @InjectQueue(QUEUES.PIPELINE) private readonly pipeline: Queue,
    @InjectQueue(QUEUES.NOTIFICATIONS) private readonly notifications: Queue,
    private readonly cache: CacheService,
  ) {}

  parseResume(resumeId: string) {
    return this.resume.add(JOBS.PARSE_RESUME, { resumeId }, { ...DEFAULT_JOB_OPTS, jobId: `parse-${resumeId}-${Date.now()}` });
  }

  searchForUser(userId: string) {
    // Dedupe: at most one search per user per 10 minutes.
    const bucket = Math.floor(Date.now() / 600_000);
    return this.jobs.add(JOBS.SEARCH_FOR_USER, { userId }, { ...DEFAULT_JOB_OPTS, jobId: `search-${userId}-${bucket}` });
  }

  /**
   * Re-scores a user after their profile or preferences change. Every call supersedes earlier pending
   * ones, so rapid edits cause one run with the latest data. `rematchPending` tells the UI to wait.
   */
  async rematchUser(userId: string) {
    const token = randomUUID();
    await this.cache.client.set(rematchKey(userId), token, 'EX', 900);
    return this.pipeline.add(JOBS.REMATCH_USER, { userId, token }, { ...DEFAULT_JOB_OPTS, jobId: `rematch-${userId}-${token}` });
  }

  /** Re-scores every user once after the scoring rules change. Returns how many were queued. */
  async rematchAllOnNewRules(version: number, userIds: () => Promise<string[]>): Promise<number> {
    if ((await this.cache.client.get('match:scoring-version')) === String(version)) return 0;
    const ids = await userIds();
    for (const id of ids) await this.rematchUser(id);
    await this.cache.client.set('match:scoring-version', String(version));
    return ids.length;
  }

  rematchPending(userId: string): Promise<boolean> {
    return this.cache.client.exists(rematchKey(userId)).then((n) => n === 1);
  }

  async rematchSuperseded(userId: string, token: string): Promise<boolean> {
    const current = await this.cache.client.get(rematchKey(userId));
    return current !== null && current !== token;
  }

  /** Clears the pending marker only if no newer request arrived while this one ran. */
  async rematchDone(userId: string, token: string) {
    await this.cache.client.eval("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0", 1, rematchKey(userId), token);
  }

  matchNewJobs(since: Date) {
    return this.pipeline.add(JOBS.MATCH_NEW_JOBS, { since: since.toISOString() }, { ...DEFAULT_JOB_OPTS, jobId: `match-new-${since.getTime()}` });
  }

  autoDocs(userId: string, jobId: string) {
    return this.pipeline.add(JOBS.AUTO_DOCS, { userId, jobId }, { ...DEFAULT_JOB_OPTS, jobId: `docs-${userId}-${jobId}` });
  }

  harvestAll() {
    const bucket = Math.floor(Date.now() / 1_800_000);
    return this.jobs.add(JOBS.HARVEST_ALL, {}, { ...DEFAULT_JOB_OPTS, attempts: 1, jobId: `harvest-${bucket}` });
  }

  /** Repeatable schedules; registered once by the worker process. */
  async registerSchedules() {
    await this.jobs.upsertJobScheduler('job-harvest', { pattern: '15 */6 * * *' }, { name: JOBS.HARVEST_ALL });
    await this.jobs.upsertJobScheduler('job-sweep', { pattern: '0 */4 * * *' }, { name: JOBS.SCHEDULED_SWEEP });
    await this.notifications.upsertJobScheduler('follow-ups', { pattern: '0 9 * * *', tz: 'Asia/Kolkata' }, { name: JOBS.FOLLOW_UP_SWEEP });
    await this.notifications.upsertJobScheduler('digests', { pattern: '30 * * * *' }, { name: JOBS.DIGEST_SWEEP });
    await this.notifications.upsertJobScheduler('interview-reminders', { pattern: '*/15 * * * *' }, { name: JOBS.INTERVIEW_REMINDERS });
  }
}

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => {
        const url = new URL(config.get('REDIS_URL'));
        return {
          connection: {
            host: url.hostname,
            port: Number(url.port || 6379),
            username: url.username || undefined,
            password: url.password ? decodeURIComponent(url.password) : undefined,
            tls: url.protocol === 'rediss:' ? {} : undefined,
            maxRetriesPerRequest: null,
          },
          prefix: 'copilot',
        };
      },
    }),
    BullModule.registerQueue(
      { name: QUEUES.RESUME },
      { name: QUEUES.JOBS },
      { name: QUEUES.PIPELINE },
      { name: QUEUES.NOTIFICATIONS },
    ),
  ],
  providers: [QueueService],
  exports: [QueueService, BullModule],
})
export class QueueModule {}
