import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, Module, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public, sessionKey } from '../../common/auth';
import { ZodPipe } from '../../common/zod.pipe';
import { AppConfig } from '../../config/config.service';
import { CacheService } from '../../core/cache.service';
import { PrismaService } from '../../core/prisma.service';
import { StorageService } from '../../core/storage.service';
import { AiService } from '../ai/ai.service';
import { PasswordSchema } from '../auth/auth.controller';
import { AuthModule } from '../auth/auth.module';
import { AuthService } from '../auth/auth.service';
import { readUnsubscribeToken } from './unsubscribe';

const ChangePassword = z.object({ currentPassword: z.string().max(200).optional(), newPassword: PasswordSchema });
const DeleteAccount = z.object({ confirmEmail: z.string(), password: z.string().max(200).optional() });
const Unsubscribe = z.object({ token: z.string().max(200) });

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly cache: CacheService,
    private readonly auth: AuthService,
    private readonly config: AppConfig,
  ) {}

  /** Everything we hold about a user, in a portable format. */
  async export(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      omit: { passwordHash: true, sessionVersion: true },
      include: {
        accounts: { select: { provider: true } },
        profile: { omit: { embedding: true } },
        preferences: true,
        resumes: { omit: { storageKey: true } },
        documents: { omit: { storageKey: true } },
        applications: { include: { events: true, interviews: true } },
        matches: { where: { OR: [{ saved: true }, { dismissed: true }] }, include: { job: { select: { title: true, companyName: true, url: true } } } },
        ownedJobs: { omit: { embedding: true } },
        notifications: true,
        usage: true,
      },
    });
    return { exportedAt: new Date().toISOString(), ...user };
  }

  /** Files first: if storage fails the account still exists and the user can retry. */
  async remove(userId: string, confirmEmail: string, password?: string) {
    const user = await this.auth.checkPassword(userId, password);
    if (confirmEmail.trim().toLowerCase() !== user.email) throw new BadRequestException('Type your account email exactly to confirm');
    await this.storage.deleteUserFiles(userId);
    await this.prisma.$transaction([
      // AiUsage keeps anonymous cost totals; every other table cascades from User.
      this.prisma.aiUsage.updateMany({ where: { userId }, data: { userId: null } }),
      this.prisma.user.delete({ where: { id: userId } }),
    ]);
    await this.cache.del(sessionKey(userId), `dash:${userId}`);
  }

  async unsubscribe(token: string) {
    const userId = readUnsubscribeToken(token, this.config.get('JWT_SECRET'));
    if (!userId) throw new BadRequestException('This unsubscribe link is not valid');
    await this.prisma.jobPreference.updateMany({ where: { userId }, data: { digestFrequency: 'OFF' } });
    return { ok: true };
  }
}

@ApiTags('account')
@ApiBearerAuth()
@Controller('account')
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly auth: AuthService,
    private readonly ai: AiService,
  ) {}

  @Get('usage')
  usage(@CurrentUser() u: AuthUser) {
    return this.ai.usage(u.id, u.plan);
  }

  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @Get('export')
  export(@CurrentUser() u: AuthUser) {
    return this.account.export(u.id);
  }

  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  @Put('password')
  password(@CurrentUser() u: AuthUser, @Body(new ZodPipe(ChangePassword)) b: z.infer<typeof ChangePassword>) {
    return this.auth.changePassword(u.id, b.currentPassword, b.newPassword);
  }

  @HttpCode(200)
  @Post('sign-out-everywhere')
  signOut(@CurrentUser() u: AuthUser) {
    return this.auth.signOutEverywhere(u.id);
  }

  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  @HttpCode(204)
  @Delete()
  remove(@CurrentUser() u: AuthUser, @Body(new ZodPipe(DeleteAccount)) b: z.infer<typeof DeleteAccount>) {
    return this.account.remove(u.id, b.confirmEmail, b.password);
  }

  @Public()
  @HttpCode(200)
  @Post('unsubscribe')
  unsubscribe(@Body(new ZodPipe(Unsubscribe)) b: z.infer<typeof Unsubscribe>) {
    return this.account.unsubscribe(b.token);
  }
}

@Module({ imports: [AuthModule], controllers: [AccountController], providers: [AccountService] })
export class AccountModule {}
