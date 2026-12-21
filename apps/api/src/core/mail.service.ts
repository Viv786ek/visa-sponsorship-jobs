import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { AppConfig } from '../config/config.service';

export interface Mail {
  to: string;
  subject: string;
  /** Plain paragraphs; escaped before they go into the HTML version. */
  paragraphs: string[];
  action?: { label: string; url: string };
  footer?: string;
  unsubscribeUrl?: string;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Transactional email over SMTP. A delivery failure never fails the request that triggered it. */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport?: Transporter;

  constructor(private readonly config: AppConfig) {
    const url = config.get('SMTP_URL');
    if (url) this.transport = createTransport(url);
  }

  isConfigured(): boolean {
    return !!this.transport;
  }

  async send(m: Mail): Promise<boolean> {
    if (!this.transport) {
      // Links carry one-time secrets, so they are only printed outside production.
      this.logger.warn(`Email not sent (SMTP_URL missing): "${m.subject}"${this.config.isProd ? '' : ` ${m.action?.url ?? ''}`}`);
      return false;
    }
    const text = [...m.paragraphs, m.action ? `${m.action.label}: ${m.action.url}` : '', m.footer ?? '', m.unsubscribeUrl ? `Unsubscribe: ${m.unsubscribeUrl}` : ''].filter(Boolean).join('\n\n');
    const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;line-height:1.6">
${m.paragraphs.map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n')}
${m.action ? `<p style="margin:24px 0"><a href="${esc(m.action.url)}" style="background:#4f46e5;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${esc(m.action.label)}</a></p>` : ''}
${m.footer ? `<p style="font-size:13px;color:#64748b">${esc(m.footer)}</p>` : ''}
${m.unsubscribeUrl ? `<p style="font-size:13px;color:#64748b"><a href="${esc(m.unsubscribeUrl)}" style="color:#64748b">Unsubscribe from these emails</a></p>` : ''}
</div>`;
    try {
      await this.transport.sendMail({
        from: this.config.get('MAIL_FROM'),
        to: m.to,
        subject: m.subject,
        text,
        html,
        ...(m.unsubscribeUrl ? { list: { unsubscribe: m.unsubscribeUrl } } : {}),
      });
      return true;
    } catch (e) {
      this.logger.error(`Email "${m.subject}" failed: ${(e as Error).message}`);
      return false;
    }
  }
}
