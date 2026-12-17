import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { canHost } from './map-employee';

const PAGE_SIZE = 25;

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * One page of employees. When locationId is set, only people who work at that
   * site are returned. People at other Refex sites belong to no site here, so
   * they only show when no location filter is set.
   */
  async list(rawQuery: string, rawPage: number, locationId?: string) {
    const q = rawQuery.trim();
    const page = rawPage > 0 ? rawPage : 1;
    const parts: Prisma.EmployeeWhereInput[] = [];
    if (q) parts.push(searchWhere(q));
    if (locationId) parts.push({ locationId });
    const where: Prisma.EmployeeWhereInput = parts.length ? { AND: parts } : {};
    const [total, rows] = await Promise.all([
      this.prisma.employee.count({ where }),
      this.prisma.employee.findMany({
        where,
        include: { site: true },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { employeeCode: 'asc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ]);
    return {
      total,
      page,
      pageSize: PAGE_SIZE,
      employees: rows.map((row) => ({
        id: row.id,
        employeeCode: row.employeeCode,
        name: [row.firstName, row.lastName].filter(Boolean).join(' '),
        departmentCode: row.departmentCode,
        departmentName: row.departmentName,
        designation: row.designation,
        email: row.email,
        mobile: row.mobile,
        location: row.location,
        locationId: row.locationId,
        siteName: row.site?.name ?? '',
        companyName: row.companyName,
        employmentStatus: row.employmentStatus,
        employmentStatusDescription: row.employmentStatusDescription,
        employeeStatusDescription: row.employeeStatusDescription,
        dateOfExit: row.dateOfExit,
        canHost: canHost(row),
        syncedAt: row.syncedAt.toISOString(),
      })),
    };
  }
}

function searchWhere(q: string): Prisma.EmployeeWhereInput {
  const contains = { contains: q };
  const or: Prisma.EmployeeWhereInput[] = [
    { employeeCode: contains },
    { firstName: contains },
    { lastName: contains },
    { departmentName: contains },
    { departmentCode: contains },
  ];
  const parts = q.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    or.push({
      AND: [
        { firstName: { contains: parts[0] } },
        { lastName: { contains: parts.slice(1).join(' ') } },
      ],
    });
  }
  return { OR: or };
}
