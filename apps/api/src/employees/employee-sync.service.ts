import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { parse } from 'dotenv';
import { readFile } from 'fs/promises';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { integrationEnvPath } from '../env-file';
import { keywordList, matchLocationId } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';
import { EmployeeDraft, PAGE_SIZE, mapEmployee, rowsFromPayload } from './map-employee';

const UNCHANGED = 'Employee master could not be reached. The last sync is unchanged.';
const MAX_PAGES = 20;

@Injectable()
export class EmployeeSyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  status() {
    return {
      implemented: true,
      reason: 'Sync runs from the Employees page.',
    };
  }

  async sync(actor: AuthUser, ip: string) {
    const config = await this.readConfig();
    try {
      const drafts = await this.pull(config);
      const syncedAt = new Date();
      const sites = (
        await this.prisma.location.findMany({
          where: { active: true },
          select: { id: true, matchKeywords: true },
        })
      ).map((site) => ({ id: site.id, matchKeywords: keywordList(site.matchKeywords) }));
      await this.prisma.$transaction(
        async (tx) => {
          for (const draft of drafts) {
            const locationId = matchLocationId(sites, draft.location);
            await tx.employee.upsert({
              where: { employeeCode: draft.employeeCode },
              create: { ...draft, locationId, syncedAt },
              update: { ...draft, locationId, syncedAt },
            });
          }
        },
        { timeout: 120_000 },
      );
      const canHost = drafts.filter((row) => row.employmentStatus === '1' && !row.dateOfExit).length;
      await this.audit.record({
        actorUserId: actor.id,
        action: 'employee_sync',
        entityType: 'employee',
        entityId: null,
        metadata: { outcome: 'success', synced: drafts.length, canHost },
        ipAddress: ip,
      });
      return { synced: drafts.length, canHost };
    } catch (error) {
      await this.audit.record({
        actorUserId: actor.id,
        action: 'employee_sync',
        entityType: 'employee',
        entityId: null,
        metadata: { outcome: 'failed' },
        ipAddress: ip,
      });
      if (error instanceof ServiceUnavailableException || error instanceof BadRequestException) throw error;
      console.error('Employee sync failed.');
      throw new ServiceUnavailableException(UNCHANGED);
    }
  }

  private async pull(config: AdrenalinConfig) {
    let token = await this.login(config);
    const drafts = new Map<string, EmployeeDraft>();
    const seenFirst = new Set<string>();
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      if (tokenExpiresSoon(token)) token = await this.login(config);
      const payload = await this.employeesPage(config, token, page);
      if (payload.status === 401) {
        token = await this.login(config);
        const retry = await this.employeesPage(config, token, page);
        if (retry.status === 401) throw new ServiceUnavailableException(UNCHANGED);
        payload.status = retry.status;
        payload.data = retry.data;
      }
      if (payload.status < 200 || payload.status >= 300) throw new ServiceUnavailableException(UNCHANGED);
      const body = payload.data;
      if (!isValid(body)) throw new ServiceUnavailableException(UNCHANGED);
      const rows = rowsFromPayload(body);
      if (rows.length === 0) break;
      const firstCode = textCode(rows[0]);
      if (firstCode && seenFirst.has(firstCode)) break;
      if (firstCode) seenFirst.add(firstCode);
      for (const row of rows) {
        const draft = mapEmployee(row);
        if (draft) drafts.set(draft.employeeCode, draft);
      }
      if (rows.length < PAGE_SIZE) break;
      if (page === MAX_PAGES) throw new ServiceUnavailableException(UNCHANGED);
    }
    return [...drafts.values()];
  }

  private async login(config: AdrenalinConfig) {
    const result = await this.post(config.baseUrl, 'Authorization/UserLogin', {
      UserName: config.username,
      Password: config.password,
      CompanyId: config.companyId,
    });
    if (result.status < 200 || result.status >= 300 || !isValid(result.data)) {
      throw new ServiceUnavailableException(UNCHANGED);
    }
    const data = (result.data as { Data?: unknown }).Data;
    const token = Array.isArray(data) && typeof data[0] === 'string' ? data[0].trim() : '';
    if (!token) throw new ServiceUnavailableException(UNCHANGED);
    return token;
  }

  private async employeesPage(config: AdrenalinConfig, token: string, page: number) {
    return this.post(
      config.baseUrl,
      'Employee/GetEmployeeDetails',
      {
        PAGE_NUMBER: page,
        PAGE_SIZE: PAGE_SIZE,
        CREATED_ON_AND_AFTER: '',
        MODIFIED_ON_AND_AFTER: '',
      },
      token,
    );
  }

  private async post(baseUrl: string, path: string, body: unknown, token?: string) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      const response = await fetch(`${baseUrl}/${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      const text = await response.text();
      let data: unknown = null;
      if (text) {
        try {
          data = JSON.parse(text) as unknown;
        } catch {
          data = null;
        }
      }
      return { status: response.status, data };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(UNCHANGED);
    }
  }

  private async readConfig(): Promise<AdrenalinConfig> {
    let env: Record<string, string>;
    try {
      env = parse(await readFile(integrationEnvPath(), 'utf8'));
    } catch {
      throw new BadRequestException('Employee master is not configured.');
    }
    const baseUrl = (env.ADRENALIN_BASE_URL ?? '').trim().replace(/\/+$/, '');
    const username = (env.ADRENALIN_USERNAME ?? '').trim();
    const password = env.ADRENALIN_PASSWORD ?? '';
    const companyId = (env.ADRENALIN_COMPANY_ID ?? '').trim();
    if (!baseUrl || !username || !password.trim() || !companyId || !safeUrl(baseUrl)) {
      throw new BadRequestException('Employee master is not configured.');
    }
    return { baseUrl, username, password, companyId };
  }
}

type AdrenalinConfig = {
  baseUrl: string;
  username: string;
  password: string;
  companyId: string;
};

function isValid(payload: unknown) {
  return Boolean(payload && typeof payload === 'object' && (payload as { IsValid?: unknown }).IsValid === true);
}

function textCode(row: Record<string, unknown>) {
  const value = row.EMPLOYEE_ID;
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function tokenExpiresSoon(token: string) {
  const part = token.split('.')[1];
  if (!part) return false;
  try {
    const json = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as { exp?: unknown };
    return typeof json.exp === 'number' && json.exp * 1000 < Date.now() + 60_000;
  } catch {
    return false;
  }
}

function safeUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}
