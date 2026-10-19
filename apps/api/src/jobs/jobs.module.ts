import { Module } from '@nestjs/common';
import { ColaJobsService } from './cola-jobs.service.js';

@Module({ providers: [ColaJobsService], exports: [ColaJobsService] })
export class JobsModule {}
