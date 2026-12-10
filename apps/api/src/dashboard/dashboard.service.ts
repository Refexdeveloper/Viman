import { Injectable } from '@nestjs/common';
import { ApprovalState, Prisma, RegistrationStatus } from '@prisma/client';
import { HOST_APPROVAL_KEY, isApprovalOn } from '../host-approval';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get() {
    const now = new Date();
    const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const setting = await this.prisma.systemSetting.findUnique({ where: { key: HOST_APPROVAL_KEY } });
    const approvalOn = isApprovalOn(setting?.value);
    const expectedWhere: Prisma.VisitorRegistrationWhereInput = {
      status: RegistrationStatus.OPEN,
      visitDate: today,
      ...(approvalOn ? { approvalState: { in: [ApprovalState.NOT_REQUIRED, ApprovalState.APPROVED] } } : {}),
    };
    const [todayCount, onSite, expected, checkedOut, waitingForApproval, rejected, inside] = await Promise.all([
      this.prisma.visitorRegistration.count({ where: { visitDate: today } }),
      this.prisma.visitorRegistration.count({ where: { status: RegistrationStatus.CHECKED_IN } }),
      this.prisma.visitorRegistration.count({ where: expectedWhere }),
      this.prisma.visitorRegistration.count({
        where: { status: RegistrationStatus.CHECKED_OUT, checkedOutAt: { gte: dayStart, lt: dayEnd } },
      }),
      approvalOn
        ? this.prisma.visitorRegistration.count({
            where: { status: RegistrationStatus.OPEN, visitDate: today, approvalState: ApprovalState.PENDING },
          })
        : Promise.resolve(0),
      approvalOn
        ? this.prisma.visitorRegistration.count({
            where: { visitDate: today, approvalState: ApprovalState.REJECTED },
          })
        : Promise.resolve(0),
      this.prisma.visitorRegistration.findMany({
        where: { status: RegistrationStatus.CHECKED_IN },
        include: { visitor: true, host: true },
        orderBy: { checkedInAt: 'asc' },
      }),
    ]);
    return {
      today: todayCount,
      onSite,
      expected,
      waitingForApproval,
      rejected,
      checkedOut,
      onSiteNow: inside.map((row) => ({
        id: row.id,
        visitor: row.visitor.name,
        host: [row.host.firstName, row.host.lastName].filter(Boolean).join(' '),
        company: row.visitor.company,
        since: row.checkedInAt?.toISOString() ?? '',
      })),
    };
  }
}
