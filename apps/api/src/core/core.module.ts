import { Global, Module } from '@nestjs/common';
import { AppConfig } from '../config/config.service';
import { CacheService } from './cache.service';
import { MailService } from './mail.service';
import { PrismaService } from './prisma.service';
import { StorageService } from './storage.service';

@Global()
@Module({
  providers: [AppConfig, PrismaService, CacheService, StorageService, MailService],
  exports: [AppConfig, PrismaService, CacheService, StorageService, MailService],
})
export class CoreModule {}
