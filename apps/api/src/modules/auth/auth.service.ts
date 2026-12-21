import { BadRequestException, ConflictException, Injectable, UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthTokenType, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { sessionKey } from '../../common/auth';
import { AppConfig } from '../../config/config.service';
import { CacheService } from '../../core/cache.service';
import { MailService } from '../../core/mail.service';
import { PrismaService } from '../../core/prisma.service';

const DUMMY_HASH = bcrypt.hashSync('timing-equalizer-not-a-password', 12);
const TTL_MS: Record<AuthTokenType, number> = { VERIFY_EMAIL: 48 * 3_600_000, RESET_PASSWORD: 3_600_000 };
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export interface AuthResult {
  accessToken: string;
  user: { id: string; email: string; name: string | null; image: string | null; plan: string };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
    private readonly cache: CacheService,
    private readonly config: AppConfig,
  ) {}

  async register(email: string, password: string, name?: string): Promise<AuthResult> {
    const normalized = email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email: normalized } });
    if (existing) throw new ConflictException('An account with this email already exists');
    const user = await this.prisma.user.create({
      data: {
        email: normalized,
        name,
        passwordHash: await bcrypt.hash(password, 12),
        termsAcceptedAt: new Date(),
        preferences: { create: {} },
        profile: { create: { skills: [], primaryRoles: [], embedding: [] } },
      },
    });
    await this.sendVerification(user);
    return this.issue(user);
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    // Compare against a dummy hash when the user is missing to keep timing uniform.
    const hash = user?.passwordHash ?? DUMMY_HASH;
    const ok = await bcrypt.compare(password, hash);
    if (!user || !user.passwordHash || !ok) throw new UnauthorizedException('Invalid email or password');
    return this.issue(user);
  }

  /**
   * Called server-to-server by Auth.js after a successful OAuth sign-in. The provider must have
   * verified the email. If a password account with this email was never verified, whoever created it
   * did not prove they own the address, so its password and sessions are dropped before linking.
   */
  async upsertOAuth(input: {
    email: string;
    emailVerified: boolean;
    name?: string | null;
    image?: string | null;
    provider: string;
    providerAccountId: string;
  }): Promise<AuthResult> {
    const linked = await this.prisma.oAuthAccount.findUnique({
      where: { provider_providerAccountId: { provider: input.provider, providerAccountId: input.providerAccountId } },
      include: { user: true },
    });
    if (linked) return this.issue(linked.user);

    if (!input.emailVerified) throw new UnauthorizedException(`Verify your email address with ${input.provider} first`);
    const email = input.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    const account = { create: { provider: input.provider, providerAccountId: input.providerAccountId } };
    const user = existing
      ? await this.prisma.user.update({
          where: { id: existing.id },
          data: {
            name: existing.name ?? input.name,
            image: existing.image ?? input.image,
            accounts: account,
            ...(existing.emailVerified ? {} : { emailVerified: new Date(), passwordHash: null, sessionVersion: { increment: 1 } }),
          },
        })
      : await this.prisma.user.create({
          data: {
            email,
            name: input.name,
            image: input.image,
            emailVerified: new Date(),
            termsAcceptedAt: new Date(),
            accounts: account,
            preferences: { create: {} },
            profile: { create: { skills: [], primaryRoles: [], embedding: [] } },
          },
        });
    await this.cache.del(sessionKey(user.id));
    return this.issue(user);
  }

  async me(userId: string) {
    const { passwordHash, ...u } = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, name: true, image: true, plan: true, role: true, createdAt: true, emailVerified: true, passwordHash: true },
    });
    return { ...u, hasPassword: !!passwordHash, emailEnabled: this.mail.isConfigured() };
  }

  /* ---------------- email links ---------------- */

  private async createToken(userId: string, type: AuthTokenType): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    // Only the newest link of each kind works.
    await this.prisma.$transaction([
      this.prisma.authToken.deleteMany({ where: { userId, type } }),
      this.prisma.authToken.create({ data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + TTL_MS[type]) } }),
    ]);
    return token;
  }

  private async consumeToken(token: string, type: AuthTokenType): Promise<string> {
    const row = await this.prisma.authToken.findUnique({ where: { tokenHash: sha256(token) } });
    // The conditional update makes the link single-use even when two requests race.
    const used =
      row && row.type === type && row.expiresAt > new Date()
        ? (await this.prisma.authToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } })).count
        : 0;
    if (!row || !used) throw new BadRequestException('This link is invalid or has expired. Request a new one.');
    return row.userId;
  }

  private link(path: string, token: string) {
    return `${this.config.get('APP_URL').replace(/\/$/, '')}${path}?token=${token}`;
  }

  async sendVerification(user: Pick<User, 'id' | 'email' | 'emailVerified'>): Promise<void> {
    if (user.emailVerified) return;
    const token = await this.createToken(user.id, 'VERIFY_EMAIL');
    await this.mail.send({
      to: user.email,
      subject: 'Confirm your email',
      paragraphs: ['Confirm your email address to receive job match emails and to be able to recover your account.'],
      action: { label: 'Confirm email', url: this.link('/verify-email', token) },
      footer: 'This link works for 48 hours. If you did not create an account, ignore this email.',
    });
  }

  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    await this.sendVerification(user);
    return { sent: this.mail.isConfigured() && !user.emailVerified };
  }

  async verifyEmail(token: string) {
    const userId = await this.consumeToken(token, 'VERIFY_EMAIL');
    await this.prisma.user.update({ where: { id: userId }, data: { emailVerified: new Date() } });
    return { ok: true };
  }

  /** Always answers the same way, so it cannot be used to find out who has an account. */
  async forgotPassword(email: string) {
    // Development prints the link instead of sending it.
    if (this.config.isProd && !this.mail.isConfigured()) throw new ServiceUnavailableException('This site cannot send email yet, so passwords cannot be reset.');
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (user) {
      const token = await this.createToken(user.id, 'RESET_PASSWORD');
      // Not awaited: response time must not reveal that the account exists.
      void this.mail.send({
        to: user.email,
        subject: 'Reset your password',
        paragraphs: ['Someone asked to reset the password for this account. If it was you, choose a new one below.'],
        action: { label: 'Choose a new password', url: this.link('/reset-password', token) },
        footer: 'This link works once, for one hour. If you did not ask for it, ignore this email and your password stays the same.',
      });
    }
    return { ok: true };
  }

  async resetPassword(token: string, password: string) {
    const userId = await this.consumeToken(token, 'RESET_PASSWORD');
    // Receiving the link also proves the address is theirs.
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(password, 12), emailVerified: new Date(), sessionVersion: { increment: 1 } },
    });
    await this.cache.del(sessionKey(userId));
    return { ok: true };
  }

  async checkPassword(userId: string, password: string | undefined) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.passwordHash && !(await bcrypt.compare(password ?? '', user.passwordHash))) throw new BadRequestException('Current password is incorrect');
    return user;
  }

  async changePassword(userId: string, current: string | undefined, next: string) {
    await this.checkPassword(userId, current);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(next, 12) } });
    return this.signOutEverywhere(userId);
  }

  /** Invalidates every access token issued so far. */
  async signOutEverywhere(userId: string) {
    await this.prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
    await this.cache.del(sessionKey(userId));
    return { ok: true };
  }

  private async issue(user: User): Promise<AuthResult> {
    const accessToken = await this.jwt.signAsync({ sub: user.id, sv: user.sessionVersion });
    return {
      accessToken,
      user: { id: user.id, email: user.email, name: user.name, image: user.image, plan: user.plan },
    };
  }
}
