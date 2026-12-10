import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { canHost } from './map-employee';

const PAGE_SIZE = 25;

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(rawQuery: string, rawPage: number) {
    const q = rawQuery.trim();
    const page = rawPage > 0 ? rawPage : 1;
    const where = q ? searchWhere(q) : {};
    const [total, rows] = await Promise.all([
      this.prisma.employee.count({ where }),
      this.prisma.employee.findMany({
        where,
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
  const contains = { contains: q, mode: 'insensitive' as const };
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
        { firstName: { contains: parts[0], mode: 'insensitive' } },
        { lastName: { contains: parts.slice(1).join(' '), mode: 'insensitive' } },
      ],
    });
  }
  return { OR: or };
}
