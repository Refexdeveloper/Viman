import { BadRequestException, Injectable } from '@nestjs/common';
import { parse } from 'dotenv';
import { readFile, unlink, writeFile } from 'fs/promises';
import { dirname, join } from 'path';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { EmployeeSyncService } from '../employees/employee-sync.service';
import { integrationEnvPath, renderEnv } from '../env-file';
import { DIAL4SMS_SEND_PATH } from './dial4sms';
import { UpdateIntegrationsDto } from './dto/update-integrations.dto';

const TEXT_FIELDS: [keyof UpdateIntegrationsDto, string][] = [
  ['adrenalinBaseUrl', 'ADRENALIN_BASE_URL'],
  ['adrenalinCompanyId', 'ADRENALIN_COMPANY_ID'],
  ['smsBaseUrl', 'SMS_BASE_URL'],
  ['smsSenderId', 'SMS_SENDER_ID'],
  ['smsTemplateId', 'SMS_TEMPLATE_ID'],
  ['smtpHost', 'SMTP_HOST'],
  ['smtpPort', 'SMTP_PORT'],
  ['smtpFrom', 'SMTP_FROM'],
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
  ) {}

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
