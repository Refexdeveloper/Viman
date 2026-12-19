import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ApprovalState, Prisma, RegistrationStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { canHost } from '../employees/map-employee';
import { HOST_APPROVAL_KEY, isApprovalOn } from '../host-approval';
import { LocationsService } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReportQueryDto } from './dto/report-query.dto';

const PAGE_SIZE = 25;

const reportInclude = {
  visitor: true,
  purpose: true,
  host: true,
  location: true,
} satisfies Prisma.VisitorRegistrationInclude;

type ReportRow = Prisma.VisitorRegistrationGetPayload<{ include: typeof reportInclude }>;

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly locations: LocationsService,
  ) {}

  async list(query: ReportQueryDto, actor: AuthUser) {
    const { from, to } = reportRange(query.from, query.to);
    const locationId = await this.locations.scope(actor, query.locationId);
    const where = reportWhere(query, from, to, locationId);
    const page = query.page && query.page > 0 ? query.page : 1;
    const [total, rows, purposes, approvalEnabled] = await Promise.all([
      this.prisma.visitorRegistration.count({ where }),
      this.prisma.visitorRegistration.findMany({
        where,
        include: reportInclude,
        orderBy: [{ visitDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.visitPurpose.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
      this.approvalEnabled(),
    ]);
    return {
      total,
      page,
      pageSize: PAGE_SIZE,
      approvalEnabled,
      purposes: purposes.map((purpose) => ({ id: purpose.id, name: purpose.name })),
      visits: rows.map((row) => this.toReport(row, actor, approvalEnabled)),
    };
  }

  /** All matching visits for the same filters as the report list, as a CSV file. */
  async exportCsv(query: ReportQueryDto, actor: AuthUser) {
    const { from, to } = reportRange(query.from, query.to);
    const locationId = await this.locations.scope(actor, query.locationId);
    const where = reportWhere(query, from, to, locationId);
    const rows = await this.prisma.visitorRegistration.findMany({
      where,
      include: reportInclude,
      orderBy: [{ visitDate: 'desc' }, { createdAt: 'desc' }],
    });
    const header = [
      'Number',
      'Visitor',
      'Mobile',
      'Email',
      'Company',
      'Location',
      'Host',
      'Purpose',
      'Date',
      'Time',
      'Status',
    ];
    const lines = [
      header.map(csvCell).join(','),
      ...rows.map((row) =>
        [
          row.registrationNo,
          row.visitor.name,
          row.visitor.mobile,
          row.visitor.email || row.visitor.personalEmail || '',
          row.visitor.company,
          row.location.name,
          [row.host.firstName, row.host.lastName].filter(Boolean).join(' '),
          row.purpose.isOther ? row.customPurpose : row.purpose.name,
          row.visitDate.toISOString().slice(0, 10),
          row.arrivalTime,
          reportStatusLabel(row),
        ]
          .map(csvCell)
          .join(','),
      ),
    ];
    const fromDay = from.toISOString().slice(0, 10);
    const toDay = to.toISOString().slice(0, 10);
    return {
      filename: `viman-reports-${fromDay}-to-${toDay}.csv`,
      csv: `\uFEFF${lines.join('\r\n')}\r\n`,
    };
  }

  async hosts(rawQuery: string, actor: AuthUser, requestedLocation?: string) {
    const q = rawQuery.trim();
    if (q.length < 2) return { hosts: [] };
    const locationId = await this.locations.scope(actor, requestedLocation);
    const contains = { contains: q };
    const rows = await this.prisma.employee.findMany({
      where: {
        employmentStatus: '1',
        dateOfExit: null,
        ...(locationId ? { locationId } : {}),
        OR: [{ employeeCode: contains }, { firstName: contains }, { lastName: contains }, { departmentName: contains }],
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 20,
    });
    return {
      hosts: rows.filter((row) => canHost(row)).map((row) => ({
        id: row.id,
        employeeCode: row.employeeCode,
        name: [row.firstName, row.lastName].filter(Boolean).join(' '),
        departmentName: row.departmentName || row.departmentCode,
      })),
    };
  }

  async setApproval(enabled: boolean, actor: AuthUser, ip: string) {
    await this.prisma.systemSetting.upsert({
      where: { key: HOST_APPROVAL_KEY },
      create: { key: HOST_APPROVAL_KEY, value: enabled ? 'true' : 'false' },
      update: { value: enabled ? 'true' : 'false' },
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: 'host_approval',
      entityType: 'system_setting',
      entityId: null,
      metadata: { enabled },
      ipAddress: ip,
    });
    return { enabled };
  }

  async decide(id: string, decision: 'approve' | 'reject', actor: AuthUser, ip: string) {
    const approvalEnabled = await this.approvalEnabled();
    if (!approvalEnabled) throw new BadRequestException('Host approval is turned off.');
    const row = await this.prisma.visitorRegistration.findUnique({ where: { id }, include: reportInclude });
    if (!row || !this.locations.canSee(actor, row.locationId)) {
      throw new NotFoundException('Registration was not found.');
    }
    if (row.status === RegistrationStatus.CHECKED_IN) {
      throw new BadRequestException('This visitor is already checked in.');
    }
    if (row.status === RegistrationStatus.CHECKED_OUT) {
      throw new BadRequestException('This visit is already checked out.');
    }
    if (!this.canDecide(row, actor)) throw new ForbiddenException('You do not have access.');
    const approvalState = decision === 'approve' ? ApprovalState.APPROVED : ApprovalState.REJECTED;
    const updated = await this.prisma.visitorRegistration.update({
      where: { id: row.id },
      data: { approvalState, decidedAt: new Date() },
      include: reportInclude,
    });
    await this.audit.record({
      actorUserId: actor.id,
      action: decision === 'approve' ? 'visitor_approve' : 'visitor_reject',
      entityType: 'visitor_registration',
      entityId: updated.id,
      metadata: { registrationNo: updated.registrationNo },
      ipAddress: ip,
    });
    return { visit: this.toReport(updated, actor, true) };
  }

  private canDecide(row: ReportRow, actor: AuthUser) {
    if (actor.permissions.has('visitors.approve')) return true;
    const actorEmail = actor.email.trim().toLowerCase();
    const hostEmail = row.host.email.trim().toLowerCase();
    return actorEmail.length > 0 && actorEmail === hostEmail;
  }

  private toReport(row: ReportRow, actor: AuthUser, approvalEnabled: boolean) {
    return {
      id: row.id,
      registrationNo: row.registrationNo,
      name: row.visitor.name,
      mobile: row.visitor.mobile,
      company: row.visitor.company,
      locationName: row.location.name,
      groupId: row.groupId,
      hostName: [row.host.firstName, row.host.lastName].filter(Boolean).join(' '),
      purpose: row.purpose.isOther ? row.customPurpose : row.purpose.name,
      visitDate: row.visitDate.toISOString().slice(0, 10),
      arrivalTime: row.arrivalTime,
      visitorCount: row.visitorCount,
      status: row.status,
      approvalState: row.approvalState,
      canDecide: approvalEnabled && row.status === RegistrationStatus.OPEN && this.canDecide(row, actor),
    };
  }

  private async approvalEnabled() {
    const setting = await this.prisma.systemSetting.findUnique({ where: { key: HOST_APPROVAL_KEY } });
    return isApprovalOn(setting?.value);
  }
}

function reportWhere(
  query: ReportQueryDto,
  from: Date,
  to: Date,
  locationId?: string,
): Prisma.VisitorRegistrationWhereInput {
  const where: Prisma.VisitorRegistrationWhereInput = { visitDate: { gte: from, lte: to } };
  if (locationId) where.locationId = locationId;
  if (query.purposeId) where.purposeId = query.purposeId;
  if (query.hostId) where.hostEmployeeId = query.hostId;
  if (query.status === 'EXPECTED') {
    where.status = RegistrationStatus.OPEN;
    where.approvalState = { in: [ApprovalState.NOT_REQUIRED, ApprovalState.APPROVED] };
  } else if (query.status === 'WAITING') {
    where.status = RegistrationStatus.OPEN;
    where.approvalState = ApprovalState.PENDING;
  } else if (query.status === 'REJECTED') {
    where.approvalState = ApprovalState.REJECTED;
  } else if (query.status === 'ON_SITE') {
    where.status = RegistrationStatus.CHECKED_IN;
  } else if (query.status === 'CHECKED_OUT') {
    where.status = RegistrationStatus.CHECKED_OUT;
  }
  return where;
}

function reportRange(fromRaw?: string, toRaw?: string) {
  const today = localTodayUtc();
  const from = fromRaw ? parseDay(fromRaw) : toRaw ? parseDay(toRaw) : today;
  const to = toRaw ? parseDay(toRaw) : fromRaw ? parseDay(fromRaw) : today;
  if (from.getTime() > to.getTime()) throw new BadRequestException('Enter the date range.');
  const days = (to.getTime() - from.getTime()) / 86400000;
  if (days > 366) throw new BadRequestException('Choose a range of one year or less.');
  return { from, to };
}

function parseDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Enter the date range.');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException('Enter the date range.');
  }
  return date;
}

function localTodayUtc() {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

function reportStatusLabel(row: ReportRow) {
  if (row.status === RegistrationStatus.CHECKED_IN) return 'On site';
  if (row.status === RegistrationStatus.CHECKED_OUT) return 'Checked out';
  if (row.approvalState === ApprovalState.PENDING) return 'Waiting for the host';
  if (row.approvalState === ApprovalState.REJECTED) return 'Rejected';
  return 'Expected';
}

function csvCell(value: string) {
  const text = value.replace(/\r?\n/g, ' ').trim();
  if (/[",]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}
