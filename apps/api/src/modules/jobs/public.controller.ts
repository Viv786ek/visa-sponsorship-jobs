import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/auth';
import { JobsService } from './jobs.service';

/** Aggregate index size for the landing page. No job or user data. */
@ApiTags('public')
@Controller('public')
export class PublicStatsController {
  constructor(private readonly jobs: JobsService) {}

  @Public()
  @Get('stats')
  async stats() {
    const [index, countries] = await Promise.all([this.jobs.sourcesStatus(), this.jobs.countries()]);
    return { generatedAt: index.generatedAt ?? null, totalJobs: index.totalJobs, companies: index.companies, countries: countries.withJobs };
  }

  /** Employers whose open postings offer visa sponsorship, with the sentence that says so. */
  @Public()
  @Get('sponsors')
  sponsors() {
    return this.jobs.sponsors();
  }
}
