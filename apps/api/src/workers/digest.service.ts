import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../config/config.service';
import { MailService } from '../core/mail.service';
import { PrismaService } from '../core/prisma.service';
import { unsubscribeToken } from '../modules/account/unsubscribe';

const DAY = 86_400_000;

/** Emails each opted-in, verified user their best new matches, daily or weekly. Sends nothing when there is nothing new. */
@Injectable()
export class DigestService {
  private readonly logger = new Logger(DigestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: AppConfig,
  ) {}

  async run(): Promise<{ sent: number }> {
    if (!this.mail.isConfigured()) return { sent: 0 };
    const now = Date.now();
    // An hour of slack keeps an hourly sweep from drifting later every day.
    const due = (days: number) => ({ OR: [{ lastDigestAt: null }, { lastDigestAt: { lt: new Date(now - days * DAY + 3_600_000) } }] });
    const prefs = await this.prisma.jobPreference.findMany({
      where: {
        user: { emailVerified: { not: null } },
        OR: [{ AND: [{ digestFrequency: 'DAILY' }, due(1)] }, { AND: [{ digestFrequency: 'WEEKLY' }, due(7)] }],
      },
      select: { id: true, userId: true, minMatchScore: true, digestFrequency: true, lastDigestAt: true, user: { select: { email: true, name: true } } },
      orderBy: { lastDigestAt: { sort: 'asc', nulls: 'first' } },
      take: 1000,
    });
    const app = this.config.get('APP_URL').replace(/\/$/, '');
    let sent = 0;
    for (const p of prefs) {
      const weekly = p.digestFrequency === 'WEEKLY';
      const where = {
        userId: p.userId,
        dismissed: false,
        saved: false,
        score: { gte: p.minMatchScore },
        createdAt: { gt: p.lastDigestAt ?? new Date(now - (weekly ? 7 : 1) * DAY) },
        job: { isActive: true },
      };
      const [matches, total] = await Promise.all([
        this.prisma.jobMatch.findMany({ where, orderBy: { score: 'desc' }, take: 5, include: { job: { select: { title: true, companyName: true, location: true } } } }),
        this.prisma.jobMatch.count({ where }),
      ]);
      if (!matches.length) continue;
      const ok = await this.mail.send({
        to: p.user.email,
        subject: `${total} new job${total === 1 ? '' : 's'} for you: ${matches[0].job.title} at ${matches[0].job.companyName}`,
        paragraphs: [
          `Hi${p.user.name ? ` ${p.user.name.split(' ')[0]}` : ''}, here are your best new matches${weekly ? ' this week' : ''}:`,
          ...matches.map((m) => `${m.score}% · ${m.job.title}\n${m.job.companyName}${m.job.location ? ` · ${m.job.location}` : ''}`),
        ],
        action: { label: total > matches.length ? `See all ${total}` : 'Open my matches', url: `${app}/jobs` },
        unsubscribeUrl: `${app}/unsubscribe?token=${unsubscribeToken(p.userId, this.config.get('JWT_SECRET'))}`,
      });
      // Recorded only on success, so a mail outage does not swallow the matches.
      if (ok) {
        await this.prisma.jobPreference.update({ where: { id: p.id }, data: { lastDigestAt: new Date() } });
        sent++;
      }
    }
    if (sent) this.logger.log(`Sent ${sent} digests`);
    return { sent };
  }
}
