import { BadRequestException, Injectable } from '@nestjs/common';
import { ApprovalState, Prisma, RegistrationStatus } from '@prisma/client';
import { AuthUser } from '../common/auth-user';
import { canHost } from '../employees/map-employee';
import { HOST_APPROVAL_KEY, isApprovalOn } from '../host-approval';
import { LocationsService } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: LocationsService,
  ) {}

  async get(
    actor: AuthUser,
    query: { locationId?: string; from?: string; to?: string; purposeId?: string; hostId?: string },
  ) {
    const locationId = await this.locations.scope(actor, query.locationId);
    const range = resolveRange(query.from, query.to);
    const filters: Prisma.VisitorRegistrationWhereInput = {
      ...(locationId ? { locationId } : {}),
      ...(query.purposeId ? { purposeId: query.purposeId } : {}),
      ...(query.hostId ? { hostEmployeeId: query.hostId } : {}),
    };
    const visitDateFilter = range ? { visitDate: { gte: range.visitFrom, lte: range.visitTo } } : {};
    const setting = await this.prisma.systemSetting.findUnique({ where: { key: HOST_APPROVAL_KEY } });
    const approvalOn = isApprovalOn(setting?.value);
    const expectedWhere: Prisma.VisitorRegistrationWhereInput = {
      ...filters,
      ...visitDateFilter,
      status: RegistrationStatus.OPEN,
      ...(approvalOn ? { approvalState: { in: [ApprovalState.NOT_REQUIRED, ApprovalState.APPROVED] } } : {}),
    };

    const checkedOutWhere: Prisma.VisitorRegistrationWhereInput = {
      ...filters,
      status: RegistrationStatus.CHECKED_OUT,
      ...(range ? { checkedOutAt: { gte: range.outFrom, lt: range.outTo } } : {}),
    };
    const [todayCount, onSite, expected, checkedOut, purposes, rows] = await Promise.all([
      this.prisma.visitorRegistration.count({
        where: { ...filters, ...visitDateFilter },
      }),
      this.prisma.visitorRegistration.count({
        where: { ...filters, status: RegistrationStatus.CHECKED_IN },
      }),
      this.prisma.visitorRegistration.count({ where: expectedWhere }),
      this.prisma.visitorRegistration.count({ where: checkedOutWhere }),
      this.prisma.visitPurpose.findMany({
        where: { active: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true },
      }),
      this.prisma.visitorRegistration.findMany({
        where: {
          ...filters,
          OR: [
            range ? { visitDate: { gte: range.visitFrom, lte: range.visitTo } } : {},
            { status: RegistrationStatus.CHECKED_IN },
            range
              ? { status: RegistrationStatus.CHECKED_OUT, checkedOutAt: { gte: range.outFrom, lt: range.outTo } }
              : { status: RegistrationStatus.CHECKED_OUT },
          ],
        },
        include: { visitor: true, host: true, location: true, purpose: true },
        orderBy: [{ visitDate: 'desc' }, { arrivalTime: 'desc' }],
        take: 300,
      }),
    ]);

    const visits = rows.map((row) => {
      const inPeriod = !range || (row.visitDate >= range.visitFrom && row.visitDate <= range.visitTo);
      const approved =
        !approvalOn ||
        row.approvalState === ApprovalState.NOT_REQUIRED ||
        row.approvalState === ApprovalState.APPROVED;
      const leftInPeriod =
        row.status === RegistrationStatus.CHECKED_OUT &&
        (!range || (row.checkedOutAt != null && row.checkedOutAt >= range.outFrom && row.checkedOutAt < range.outTo));
      const groups = [
        ...(inPeriod ? ['visitors'] : []),
        ...(inPeriod && row.status === RegistrationStatus.OPEN && approved ? ['expected'] : []),
        ...(row.status === RegistrationStatus.CHECKED_IN ? ['onSite'] : []),
        ...(leftInPeriod ? ['checkedOut'] : []),
      ];
      return {
        id: row.id,
        visitor: row.visitor.name,
        host: [row.host.firstName, row.host.lastName].filter(Boolean).join(' '),
        company: row.visitor.company,
        locationName: row.location.name,
        purposeName: row.purpose.name,
        status: row.status,
        visitDate: row.visitDate.toISOString().slice(0, 10),
        since: row.checkedInAt?.toISOString() ?? '',
        groups,
      };
    });

    return {
      from: range?.from ?? null,
      to: range?.to ?? null,
      periodLabel: range?.label ?? 'All time',
      today: todayCount,
      onSite,
      expected,
      checkedOut,
      purposes,
      visits,
      onSiteNow: visits
        .filter((row) => row.groups.includes('onSite'))
        .map((row) => ({
          id: row.id,
          visitor: row.visitor,
          host: row.host,
          company: row.company,
          locationName: row.locationName,
          since: row.since,
        })),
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
        OR: [{ firstName: contains }, { lastName: contains }, { employeeCode: contains }, { email: contains }],
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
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
}

function resolveRange(fromRaw?: string, toRaw?: string) {
  if (!fromRaw && !toRaw) return null;
  if (!fromRaw || !toRaw) throw new BadRequestException('Enter both from and to dates.');
  const fromLocal = parseLocalDay(fromRaw);
  const toLocal = parseLocalDay(toRaw);
  if (toLocal < fromLocal) throw new BadRequestException('The to date must be on or after the from date.');
  const outTo = new Date(toLocal);
  outTo.setDate(outTo.getDate() + 1);
  return {
    from: fromRaw,
    to: toRaw,
    visitFrom: utcDay(fromLocal),
    visitTo: utcDay(toLocal),
    outFrom: fromLocal,
    outTo,
    label: fromRaw === toRaw ? formatDay(fromLocal) : `${formatDay(fromLocal)} – ${formatDay(toLocal)}`,
  };
}

function parseLocalDay(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    throw new BadRequestException('Enter a valid date.');
  }
  return date;
}

function utcDay(localMidnight: Date) {
  return new Date(Date.UTC(localMidnight.getFullYear(), localMidnight.getMonth(), localMidnight.getDate()));
}

function formatDay(date: Date) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}
