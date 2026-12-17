import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { parse } from 'dotenv';
import { readFile } from 'fs/promises';
import { createTransport } from 'nodemailer';
import { integrationEnvPath } from '../env-file';

type MailConfig = {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
  frontDesk: string;
};

export type RegistrationNotice = {
  locationName: string;
  channel: 'desk' | 'phone';
  visitDate: string;
  arrivalTime: string;
  purpose: string;
  company: string;
  remarks: string;
  hostName: string;
  hostEmail: string;
  /** Everyone registered in this save. More than one means a group. */
  visitors: { name: string; mobile: string; registrationNo: string }[];
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sends email through the SMTP settings. The settings file is read on every send,
 * so a change saved on the Settings page applies straight away.
 */
@Injectable()
export class MailService {
  private readonly log = new Logger('Mail');

  async isConfigured() {
    return (await this.readConfig()) !== null;
  }

  async frontDesk() {
    return (await this.readConfig())?.frontDesk ?? '';
  }

  /** Sends one message. Throws a short, safe message when it cannot be sent. */
  async send(message: { to: string[]; subject: string; text: string; html: string }) {
    const config = await this.readConfig();
    if (!config) throw new ServiceUnavailableException('Email is not configured.');
    const to = [...new Set(message.to.map((address) => address.trim()).filter((address) => EMAIL.test(address)))];
    if (to.length === 0) throw new ServiceUnavailableException('There is no one to send the email to.');
    const transport = createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      requireTLS: config.port !== 465 && config.port !== 25,
      auth: config.user ? { user: config.user, pass: config.password } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    try {
      await transport.sendMail({
        from: { name: 'Viman visitor desk', address: config.from },
        to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    } catch (error) {
      const code = (error as { code?: string }).code ?? 'UNKNOWN';
      this.log.warn(`Email could not be sent (${code}).`);
      throw new ServiceUnavailableException(describeFailure(code));
    } finally {
      transport.close();
    }
  }

  async sendTest(to: string) {
    const when = new Date().toLocaleString('en-GB');
    await this.send({
      to: [to],
      subject: 'Viman test email',
      text: `This is a test email from Viman, sent ${when}. Email is set up correctly.`,
      html: `<p>This is a test email from Viman, sent ${escapeHtml(when)}.</p><p>Email is set up correctly.</p>`,
    });
  }

  /**
   * Tells the host and the Front Desk that visitors have been registered.
   * It never throws: a mail problem must not stop a registration.
   */
  async notifyRegistration(notice: RegistrationNotice) {
    try {
      const config = await this.readConfig();
      if (!config) return;
      const lead = notice.visitors[0];
      if (!lead) return;
      const extra = notice.visitors.length - 1;
      const subject =
        extra > 0
          ? `New group visit at ${notice.locationName}: ${lead.name} and ${extra} more for ${notice.hostName}`
          : `New visitor at ${notice.locationName}: ${lead.name} for ${notice.hostName}`;
      const rows: [string, string][] = [
        ['Location', notice.locationName],
        ['Host', notice.hostName],
        ['Company', notice.company],
        ['Purpose', notice.purpose],
        ['Visit date', `${notice.visitDate} ${notice.arrivalTime}`],
        ['Registered', notice.channel === 'phone' ? 'By the visitor, on a phone' : 'At the front desk'],
      ];
      if (notice.remarks) rows.push(['Remarks', notice.remarks]);
      const people = notice.visitors.map((v) => `${v.name} (${v.mobile}) - ${v.registrationNo}`);
      const text = [
        subject,
        '',
        ...rows.map(([label, value]) => `${label}: ${value}`),
        '',
        notice.visitors.length > 1 ? 'Visitors:' : 'Visitor:',
        ...people.map((line) => `- ${line}`),
      ].join('\n');
      const html =
        `<h3>${escapeHtml(subject)}</h3><table cellpadding="4">` +
        rows.map(([label, value]) => `<tr><td><b>${escapeHtml(label)}</b></td><td>${escapeHtml(value)}</td></tr>`).join('') +
        `</table><p><b>${notice.visitors.length > 1 ? 'Visitors' : 'Visitor'}</b></p><ul>` +
        people.map((line) => `<li>${escapeHtml(line)}</li>`).join('') +
        '</ul>';
      await this.send({ to: [notice.hostEmail, config.frontDesk], subject, text, html });
    } catch {
      // Already logged in send(). The registration stands.
    }
  }

  private async readConfig(): Promise<MailConfig | null> {
    let env: Record<string, string>;
    try {
      env = parse(await readFile(integrationEnvPath(), 'utf8'));
    } catch {
      return null;
    }
    const host = (env.SMTP_HOST ?? '').trim();
    const port = Number((env.SMTP_PORT ?? '').trim() || '587');
    const user = (env.SMTP_USER ?? '').trim();
    // Google shows app passwords in groups of four with spaces. They are entered without them.
    const rawPassword = env.SMTP_PASSWORD ?? '';
    const password = /(^|\.)(gmail|googlemail)\.com$/i.test(host) ? rawPassword.replace(/\s+/g, '') : rawPassword;
    const from = (env.SMTP_FROM ?? '').trim() || user;
    const frontDesk = (env.SMTP_FRONT_DESK ?? '').trim() || from;
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !EMAIL.test(from)) return null;
    if (user && !password) return null;
    return { host, port, user, password, from, frontDesk };
  }
}

function describeFailure(code: string) {
  if (code === 'EAUTH') return 'The email server rejected the username or password.';
  if (code === 'ECONNECTION' || code === 'ETIMEDOUT' || code === 'ESOCKET' || code === 'EDNS') {
    return 'The email server could not be reached.';
  }
  if (code === 'EENVELOPE') return 'The email server did not accept the address.';
  return 'The email could not be sent. Check the email settings.';
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
