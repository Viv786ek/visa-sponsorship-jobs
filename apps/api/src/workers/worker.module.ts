import { Logger, Module, OnApplicationBootstrap } from '@nestjs/common';
import { AppModule, sharedImports } from '../app.module';
import { AppConfig } from '../config/config.service';
import { SCORING_VERSION } from '@copilot/shared';
import { PrismaService } from '../core/prisma.service';
import { ApplicationsModule } from '../modules/applications/applications.module';
import { DocumentsModule } from '../modules/documents/documents.module';
import { JobsModule } from '../modules/jobs/jobs.module';
import { QueueService } from '../modules/queue/queue.module';
import { ResumesModule } from '../modules/resumes/resumes.module';
import { DigestService } from './digest.service';
import { JobSearchProcessor, NotificationsProcessor, PipelineProcessor, ResumeProcessor } from './processors';

@Module({
  imports: [ResumesModule, JobsModule, DocumentsModule, ApplicationsModule],
  providers: [DigestService, ResumeProcessor, JobSearchProcessor, PipelineProcessor, NotificationsProcessor],
})
export class ProcessorsModule implements OnApplicationBootstrap {
  private readonly logger = new Logger(ProcessorsModule.name);

  constructor(
    private readonly queue: QueueService,
    private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  /** Not awaited: the API must come up, and report its own health, even while Redis is unreachable. */
  onApplicationBootstrap() {
    if (!this.config.get('ENABLE_SCHEDULER')) return;
    this.start().catch((e: Error) => this.logger.error(`Could not start background schedules: ${e.message}`));
  }

  private async start() {
    await this.queue.registerSchedules();
    this.logger.log('Background schedules registered');
    // A new installation would otherwise show no jobs until the next scheduled run, up to six hours away.
    // An imported feed is checked at every start, because a sleeping host misses its schedule.
    if (this.config.get('JOB_FEED_URL') || !(await this.prisma.job.findFirst({ select: { id: true } }))) {
      this.logger.log('Collecting jobs now');
      await this.queue.harvestAll();
    }
    const users = () => this.prisma.candidateProfile.findMany({ where: { activeResumeId: { not: null } }, select: { userId: true } }).then((r) => r.map((p) => p.userId));
    const queued = await this.queue.rematchAllOnNewRules(SCORING_VERSION, users);
    if (queued) this.logger.log(`Scoring rules changed, re-scoring ${queued} users`);
  }
}

/** Dedicated worker process. */
@Module({ imports: [...sharedImports, ProcessorsModule] })
export class WorkerModule {}

/** API and background jobs in one process (RUN_WORKER=true), for a single small server. */
@Module({ imports: [AppModule, ProcessorsModule] })
export class ApiWithWorkerModule {}
