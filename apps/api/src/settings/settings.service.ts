import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { spawn } from 'child_process';
import { parse } from 'dotenv';
import { readFile, unlink, writeFile } from 'fs/promises';
import { dirname, join } from 'path';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { ID_PROOF_VIEW_KEY, isIdProofViewDecrypted, isSuperAdmin } from '../common/id-proof-settings';
import { EmployeeSyncService } from '../employees/employee-sync.service';
import { integrationEnvPath, renderEnv } from '../env-file';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { DIAL4SMS_SEND_PATH } from './dial4sms';
import { UpdateIntegrationsDto } from './dto/update-integrations.dto';

const MIGRATE_LAST_KEY = 'db_migrate_last';

const TEXT_FIELDS: [keyof UpdateIntegrationsDto, string][] = [
  ['adrenalinBaseUrl', 'ADRENALIN_BASE_URL'],
  ['adrenalinCompanyId', 'ADRENALIN_COMPANY_ID'],
  ['smsBaseUrl', 'SMS_BASE_URL'],
  ['smsSenderId', 'SMS_SENDER_ID'],
  ['smsTemplateId', 'SMS_TEMPLATE_ID'],
  ['smtpHost', 'SMTP_HOST'],
  ['smtpPort', 'SMTP_PORT'],
  ['smtpFrom', 'SMTP_FROM'],
  ['smtpFrontDesk', 'SMTP_FRONT_DESK'],
];

const SECRET_FIELDS: [keyof UpdateIntegrationsDto, string][] = [
  ['adrenalinUsername', 'ADRENALIN_USERNAME'],
  ['adrenalinPassword', 'ADRENALIN_PASSWORD'],
  ['smsUsername', 'SMS_USERNAME'],
  ['smsPassword', 'SMS_PASSWORD'],
  ['smsApiKey', 'SMS_API_KEY'],
  ['smsClientId', 'SMS_CLIENT_ID'],
  ['smtpUser', 'SMTP_USER'],
  ['smtpPassword', 'SMTP_PASSWORD'],
];

@Injectable()
export class SettingsService {
  constructor(
    private readonly employeeSync: EmployeeSyncService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly prisma: PrismaService,
  ) {}

  async security() {
    const [view, lastMigrate] = await Promise.all([
      this.prisma.systemSetting.findUnique({ where: { key: ID_PROOF_VIEW_KEY } }),
      this.prisma.systemSetting.findUnique({ where: { key: MIGRATE_LAST_KEY } }),
    ]);
    return {
      idProofViewDecrypted: isIdProofViewDecrypted(view?.value),
      encryptionConfigured: Boolean((process.env.ID_PROOF_ENCRYPTION_KEY ?? '').trim()),
      lastMigration: parseMigrateLast(lastMigrate?.value),
    };
  }

  async setIdProofView(enabled: boolean, actor: AuthUser, ip: string) {
    this.requireSuperAdmin(actor);
    const value = enabled ? 'true' : 'false';
    await this.prisma.systemSetting.upsert({
      where: { key: ID_PROOF_VIEW_KEY },
      create: { key: ID_PROOF_VIEW_KEY, value },
      update: { value },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'id_proof_view_toggle',
      entityType: 'system_setting',
      entityId: null,
      metadata: { key: ID_PROOF_VIEW_KEY, enabled },
      ipAddress: ip,
    });
    return this.security();
  }

  /**
   * Runs `npx prisma migrate deploy` from apps/api with the process env (DATABASE_URL).
   * Credentials are never returned. On Windows this uses shell spawn; Nest must have cwd access to apps/api.
   */
  async runMigrations(actor: AuthUser, ip: string) {
    this.requireSuperAdmin(actor);
    const apiRoot = join(__dirname, '..', '..');
    const result = await runPrismaMigrateDeploy(apiRoot);
    const summary = {
      ok: result.code === 0,
      at: new Date().toISOString(),
      message: result.code === 0 ? summarizeMigrateOk(result.stdout, result.stderr) : summarizeMigrateFail(result.stderr, result.stdout),
    };
    await this.prisma.systemSetting.upsert({
      where: { key: MIGRATE_LAST_KEY },
      create: { key: MIGRATE_LAST_KEY, value: JSON.stringify(summary) },
      update: { value: JSON.stringify(summary) },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'db_migrate_deploy',
      entityType: 'system_setting',
      entityId: null,
      metadata: { ok: summary.ok, message: summary.message },
      ipAddress: ip,
    });
    if (!summary.ok) {
      throw new BadRequestException(summary.message || 'Database migrations failed.');
    }
    return { ...summary, security: await this.security() };
  }

  private requireSuperAdmin(actor: AuthUser) {
    if (!isSuperAdmin(actor.roles)) {
      throw new ForbiddenException('Only a Super Administrator can do that.');
    }
  }

  /** Sends a test email so the email settings can be checked. */
  async sendTestEmail(requested: string | undefined, actor: AuthUser, ip: string) {
    const to = requested?.trim() || (await this.mail.frontDesk());
    if (!to) throw new BadRequestException('Enter a Front Desk address first.');
    await this.mail.sendTest(to);
    await this.audit.record({
      actorUserId: actor.id,
      action: 'email_test',
      entityType: 'system_setting',
      entityId: null,
      metadata: { to },
      ipAddress: ip,
    });
    return { sentTo: to };
  }

  async integrations() {
    const env = await this.readEnv();
    return {
      adrenalin: {
        baseUrl: visibleUrl(env.ADRENALIN_BASE_URL ?? ''),
        companyId: (env.ADRENALIN_COMPANY_ID ?? '').trim(),
        usernameSet: isSet(env.ADRENALIN_USERNAME),
        passwordSet: isSet(env.ADRENALIN_PASSWORD),
        sync: this.employeeSync.status(),
      },
      sms: {
        baseUrl: visibleUrl(env.SMS_BASE_URL ?? ''),
        senderId: (env.SMS_SENDER_ID ?? '').trim(),
        templateId: (env.SMS_TEMPLATE_ID ?? '').trim(),
        sendPath: DIAL4SMS_SEND_PATH,
        usernameSet: isSet(env.SMS_USERNAME),
        passwordSet: isSet(env.SMS_PASSWORD),
        apiKeySet: isSet(env.SMS_API_KEY),
        clientIdSet: isSet(env.SMS_CLIENT_ID),
      },
      email: {
        host: (env.SMTP_HOST ?? '').trim(),
        port: (env.SMTP_PORT ?? '').trim(),
        from: (env.SMTP_FROM ?? '').trim(),
        frontDesk: (env.SMTP_FRONT_DESK ?? '').trim(),
        userSet: isSet(env.SMTP_USER),
        passwordSet: isSet(env.SMTP_PASSWORD),
      },
    };
  }

  async update(input: UpdateIntegrationsDto, actor: AuthUser, ip: string) {
    const current = await this.readEnv();
    const updates = new Map<string, string>();

    for (const [field, key] of TEXT_FIELDS) {
      if (input[field] === undefined) continue;
      const value = input[field].trim();
      assertText(key, value);
      if (displayed(key, current[key] ?? '') === value) continue;
      updates.set(key, value);
    }

    for (const [field, key] of SECRET_FIELDS) {
      const value = input[field];
      if (typeof value !== 'string' || value.length === 0) continue;
      assertSecret(value);
      if ((current[key] ?? '') === value) continue;
      updates.set(key, value);
    }

    if (updates.size > 0) {
      await this.writeEnv(updates);
      await this.audit.record({
        actorUserId: actor.id,
        action: 'integrations_update',
        entityType: 'system_setting',
        entityId: null,
        metadata: { keys: [...updates.keys()] },
        ipAddress: ip,
      });
    }

    return this.integrations();
  }

  private async readEnv(): Promise<Record<string, string>> {
    try {
      const text = await readFile(integrationEnvPath(), 'utf8');
      return parse(text);
    } catch {
      throw new BadRequestException('Integration settings could not be read.');
    }
  }

  private async writeEnv(updates: Map<string, string>) {
    let file: string;
    try {
      file = integrationEnvPath();
    } catch {
      throw new BadRequestException('Integration settings could not be saved.');
    }
    const tmp = join(dirname(file), `.env.${process.pid}.tmp`);
    let original = '';
    try {
      original = await readFile(file, 'utf8');
      const next = renderEnv(original, updates);
      await writeFile(tmp, next, { encoding: 'utf8' });
      try {
        await writeFile(file, next, { encoding: 'utf8' });
      } catch (error) {
        await writeFile(file, original, { encoding: 'utf8' }).catch(() => undefined);
        throw error;
      }
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      console.error('Integration settings could not be saved.');
      throw new BadRequestException('Integration settings could not be saved.');
    } finally {
      await unlink(tmp).catch(() => undefined);
    }
  }
}

function isSet(value: string | undefined) {
  return Boolean(value && value.trim().length > 0);
}

function displayed(key: string, value: string) {
  if (key === 'ADRENALIN_BASE_URL' || key === 'SMS_BASE_URL') return visibleUrl(value);
  return value.trim();
}

function assertText(key: string, value: string) {
  if (value.includes('\n') || value.includes('\r') || value.includes('\0')) {
    throw new BadRequestException('A setting cannot span more than one line.');
  }
  if (key === 'ADRENALIN_BASE_URL' || key === 'SMS_BASE_URL') assertUrl(key, value);
  if (key === 'SMTP_PORT' && value) {
    if (!/^\d+$/.test(value)) throw new BadRequestException('Enter a valid email port.');
    const port = Number(value);
    if (port < 1 || port > 65535) throw new BadRequestException('Enter a valid email port.');
  }
  if (key === 'SMTP_FROM' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new BadRequestException('Enter a valid from address.');
  }
  if (key === 'SMTP_FRONT_DESK' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new BadRequestException('Enter a valid Front Desk address.');
  }
}

function assertSecret(value: string) {
  if (value.includes('\n') || value.includes('\r') || value.includes('\0')) {
    throw new BadRequestException('A setting cannot span more than one line.');
  }
  if (value.includes('"') && value.includes("'")) {
    throw new BadRequestException('Remove quotation marks from that value.');
  }
}

function assertUrl(key: string, value: string) {
  const label = key === 'ADRENALIN_BASE_URL' ? 'Enter a valid employee API base URL.' : 'Enter a valid SMS base URL.';
  if (!value) return;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException(label);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new BadRequestException(label);
  if (url.username || url.password || url.search || url.hash) {
    throw new BadRequestException('Remove any password or query string from the URL.');
  }
}

function visibleUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    const cut = trimmed.split('?')[0]?.split('#')[0] ?? '';
    return cut.includes('@') ? '' : cut;
  }
}

function parseMigrateLast(raw: string | undefined) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { ok?: boolean; at?: string; message?: string };
    if (typeof parsed.at !== 'string') return null;
    return {
      ok: Boolean(parsed.ok),
      at: parsed.at,
      message: typeof parsed.message === 'string' ? parsed.message : '',
    };
  } catch {
    return null;
  }
}

function runPrismaMigrateDeploy(cwd: string) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn('npx', ['prisma', 'migrate', 'deploy'], {
      cwd,
      env: process.env,
      shell: true,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => {
      resolve({ code: 1, stdout, stderr: err.message || 'Could not start prisma migrate deploy.' });
    });
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

function summarizeMigrateOk(stdout: string, stderr: string) {
  const text = `${stdout}\n${stderr}`;
  if (/No pending migrations/i.test(text)) return 'No pending migrations.';
  if (/All migrations have been successfully applied/i.test(text)) return 'All pending migrations applied.';
  if (/Applying migration/i.test(text)) return 'Migrations applied successfully.';
  return 'Migrations finished successfully.';
}

function summarizeMigrateFail(stderr: string, stdout: string) {
  const text = `${stderr}\n${stdout}`.trim();
  const line =
    text
      .split(/\r?\n/)
      .map((row) => row.trim())
      .find((row) => row && !row.toLowerCase().includes('password') && !row.toLowerCase().includes('database_url')) ??
    'Database migrations failed.';
  return line.slice(0, 280);
}
