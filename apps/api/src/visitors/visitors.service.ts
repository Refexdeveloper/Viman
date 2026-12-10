import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ApprovalState, IdProofType, Prisma, RegistrationStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import { createReadStream } from 'fs';
import { copyFile, readFile } from 'fs/promises';
import { networkInterfaces } from 'os';
import { AuditService } from '../audit/audit.service';
import { HOST_APPROVAL_KEY, isApprovalOn } from '../host-approval';
import { AuthUser } from '../common/auth-user';
import { canHost } from '../employees/map-employee';
import { PrismaService } from '../prisma/prisma.service';
import { CheckVisitDto, SaveRegistrationDto } from './dto/registration.dto';
import { cleanToken, hashToken, newToken, qrDataUrl, readValidityHours, VALIDITY_KEY, validUntil } from './pass';
import { decodePhoto, photoPath, savePhoto } from './photo';

const PAGE_SIZE = 25;
const registrationInclude = {
  visitor: true,
  purpose: true,
  host: true,
} satisfies Prisma.VisitorRegistrationInclude;

type RegistrationRow = Prisma.VisitorRegistrationGetPayload<{ include: typeof registrationInclude }>;

@Injectable()
export class VisitorsService {
  private readonly publicHits = new Map<string, { count: number; resetAt: number }>();
  private readonly visitorProofs = new Map<string, { visitorId: string; expires: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(rawPage: number) {
    const page = rawPage > 0 ? rawPage : 1;
    const where = { status: RegistrationStatus.OPEN };
    const [total, rows] = await Promise.all([
      this.prisma.visitorRegistration.count({ where }),
      this.prisma.visitorRegistration.findMany({
        where,
        include: registrationInclude,
        orderBy: [{ visitDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ]);
    return { total, page, pageSize: PAGE_SIZE, registrations: rows.map(toRegistration) };
  }

  async hosts(rawQuery: string) {
    const q = rawQuery.trim();
    if (q.length < 2) return { hosts: [] };
    const contains = { contains: q, mode: 'insensitive' as const };
    const rows = await this.prisma.employee.findMany({
      where: {
        employmentStatus: '1',
        dateOfExit: null,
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

  async phoneInvite(rawOrigin: string) {
    const url = registrationUrl(rawOrigin);
    return { url, qrDataUrl: url ? await qrDataUrl(url) : '' };
  }

  async publicPurposes() {
    const rows = await this.prisma.visitPurpose.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return {
      purposes: rows.map((row) => ({ id: row.id, name: row.name, isOther: row.isOther })),
    };
  }

  async publicHosts(query: string, ip: string) {
    this.guardPublic(ip, 'hosts');
    return this.hosts(query);
  }

  async publicVisitorSearch(rawQuery: string, ip: string) {
    this.guardPublic(ip, 'lookup');
    const q = rawQuery.trim();
    if (q.length < 2) return { visitors: [] };
    const rows = await this.prisma.visitor.findMany({
      where: { name: { contains: q, mode: 'insensitive' } },
      orderBy: [{ name: 'asc' }],
      take: 20,
      select: { id: true, name: true, mobile: true },
    });
    return {
      visitors: rows.map((row) => ({
        id: row.id,
        name: row.name,
        mobileMasked: maskMobile(row.mobile),
      })),
    };
  }

  async publicVisitorMatch(visitorId: string, rawMobile: string, ip: string) {
    this.guardPublic(ip, 'lookup');
    const mobile = normalizeMobile(rawMobile);
    const visitor = await this.prisma.visitor.findUnique({ where: { id: visitorId } });
    if (!visitor || !mobile || visitor.mobile !== mobile) {
      throw new BadRequestException('That mobile number does not match.');
    }
    const today = new Date();
    const todayUtc = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
    const open = await this.prisma.visitorRegistration.findFirst({
      where: { visitorId: visitor.id, status: RegistrationStatus.OPEN, visitDate: { gte: todayUtc } },
      include: registrationInclude,
      orderBy: { visitDate: 'asc' },
    });
    const photoRow = open?.photoFile
      ? open
      : await this.prisma.visitorRegistration.findFirst({
          where: { visitorId: visitor.id, photoFile: { not: null } },
          orderBy: { updatedAt: 'desc' },
        });
    const proof = randomBytes(24).toString('hex');
    this.visitorProofs.set(proof, { visitorId: visitor.id, expires: Date.now() + 15 * 60 * 1000 });
    return {
      proof,
      visitor: {
        name: visitor.name,
        mobile: visitor.mobile,
        email: visitor.email,
        company: visitor.company,
        photo: await photoDataUrl(photoRow?.photoFile),
      },
      visit: open
        ? {
            purposeId: open.purposeId,
            customPurpose: open.customPurpose,
            hostEmployeeId: open.hostEmployeeId,
            hostName: personName(open.host.firstName, open.host.lastName),
            department: open.department,
            visitorCount: open.visitorCount,
            visitDate: open.visitDate.toISOString().slice(0, 10),
            arrivalTime: open.arrivalTime,
            remarks: open.remarks,
          }
        : null,
    };
  }

  async publicSave(input: SaveRegistrationDto, ip: string) {
    this.guardPublic(ip, 'register');
    const result = await this.save(input, null, ip, 'phone');
    if (result.pass) return result;
    const pass = await this.issuePass(result.registration.id, null, ip);
    return { ...result, pass };
  }

  async save(input: SaveRegistrationDto, actor: AuthUser | null, ip: string, channel: 'desk' | 'phone' = 'desk') {
    const mobile = normalizeMobile(input.mobile);
    if (!mobile) throw new BadRequestException('Enter a valid mobile number.');
    const email = input.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Enter a valid email.');
    const visitDate = parseVisitDate(input.visitDate);
    const arrivalTime = input.arrivalTime.trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(arrivalTime)) throw new BadRequestException('Enter the arrival time.');
    const name = input.name.trim();
    const company = input.company.trim();
    if (!name) throw new BadRequestException('Enter the visitor name.');
    if (!company) throw new BadRequestException('Enter the company.');
    const remarks = (input.remarks ?? '').trim();

    const [purpose, host] = await Promise.all([
      this.prisma.visitPurpose.findUnique({ where: { id: input.purposeId } }),
      this.prisma.employee.findUnique({ where: { id: input.hostEmployeeId } }),
    ]);
    if (!purpose || !purpose.active) throw new BadRequestException('Choose a purpose.');
    const customPurpose = (input.customPurpose ?? '').trim();
    if (purpose.isOther && customPurpose.length < 2) throw new BadRequestException('Enter the purpose.');
    if (!host || !canHost(host)) throw new BadRequestException('Choose a host who is active.');
    const department = host.departmentName || host.departmentCode;
    if (!department) throw new BadRequestException('Choose a host with a department.');

    const photo = input.photo?.trim() ? decodePhotoOrThrow(input.photo) : null;
    const submittedId = (input.idProofNumber ?? '').trim();
    const replacingId = submittedId.length > 0 && !submittedId.includes('•');
    const issuedToken = newToken();
    const approvalOn = await this.approvalEnabled();
    const approvalUpdate = approvalOn ? { approvalState: ApprovalState.PENDING, decidedAt: null } : {};

    const proofVisitorId = this.readProof(input.proof);
    const saved = await this.prisma.$transaction(async (tx) => {
      const visitor = proofVisitorId
        ? await this.updateProvedVisitor(tx, proofVisitorId, { name, mobile, email, company })
        : await tx.visitor.upsert({
            where: { mobile },
            create: { name, mobile, email, company },
            update: { name, email, company },
          });
      const existing = await tx.visitorRegistration.findFirst({
        where: { visitorId: visitor.id, visitDate, status: RegistrationStatus.OPEN },
        include: registrationInclude,
      });
      if (replacingId && submittedId.length < 4) throw new BadRequestException('Enter the ID proof number.');
      if (!photo && !existing?.photoFile) {
        const earlier = proofVisitorId
          ? await tx.visitorRegistration.findFirst({
              where: { visitorId: visitor.id, photoFile: { not: null } },
              select: { id: true },
            })
          : null;
        if (!earlier) throw new BadRequestException('Take a photograph.');
      }

      const data = {
        purposeId: purpose.id,
        customPurpose: purpose.isOther ? customPurpose : '',
        hostEmployeeId: host.id,
        department,
        visitorCount: input.visitorCount,
        arrivalTime,
        remarks,
        idProofType: (input.idProofType as IdProofType | undefined) ?? existing?.idProofType ?? IdProofType.OTHER,
        idProofNumber: replacingId ? submittedId : existing?.idProofNumber ?? '',
        ...approvalUpdate,
      };
      if (existing) {
        const updated = await tx.visitorRegistration.update({
          where: { id: existing.id },
          data,
          include: registrationInclude,
        });
        await this.audit.record(
          {
            actorUserId: actor?.id ?? null,
            action: 'visitor_register',
            entityType: 'visitor_registration',
            entityId: updated.id,
            metadata: { registrationNo: updated.registrationNo, continued: true, channel },
            ipAddress: ip,
          },
          tx,
        );
        return { row: updated, continued: true, token: null as string | null };
      }
      const registrationNo = await nextNumber(tx);
      const created = await tx.visitorRegistration.create({
        data: {
          ...data,
          registrationNo,
          visitorId: visitor.id,
          visitDate,
          status: RegistrationStatus.OPEN,
          tokenHash: hashToken(issuedToken),
          tokenIssuedAt: new Date(),
        },
        include: registrationInclude,
      });
      await this.audit.record(
        {
          actorUserId: actor?.id ?? null,
          action: 'visitor_register',
          entityType: 'visitor_registration',
          entityId: created.id,
          metadata: { registrationNo, continued: false, channel },
          ipAddress: ip,
        },
        tx,
      );
      return { row: created, continued: false, token: issuedToken };
    });

    if (photo) {
      try {
        const fileName = await savePhoto(saved.row.id, photo);
        saved.row = await this.prisma.visitorRegistration.update({
          where: { id: saved.row.id },
          data: { photoFile: fileName },
          include: registrationInclude,
        });
      } catch {
        throw new BadRequestException('The photograph could not be saved.');
      }
    } else if (proofVisitorId && !saved.row.photoFile) {
      const reused = await this.reusePhoto(saved.row);
      if (reused) saved.row = reused;
    }
    if (input.proof) this.visitorProofs.delete(input.proof);

    const pass = saved.token ? await this.passFor(saved.row, saved.token) : null;
    return { continued: saved.continued, registration: toRegistration(saved.row), pass };
  }

  async search(rawQuery: string) {
    const q = rawQuery.trim();
    if (q.length < 2) return { visits: [] };
    const contains = { contains: q, mode: 'insensitive' as const };
    const digits = q.replace(/\D/g, '');
    const rows = await this.prisma.visitorRegistration.findMany({
      where: {
        OR: [
          { registrationNo: contains },
          { visitor: { name: contains } },
          ...(digits.length >= 2 ? [{ visitor: { mobile: { contains: digits } } }] : []),
        ],
      },
      include: registrationInclude,
      orderBy: [{ visitDate: 'desc' }, { createdAt: 'desc' }],
      take: 20,
    });
    const [hours, approvalOn] = await Promise.all([this.validityHours(), this.approvalEnabled()]);
    return { visits: rows.map((row) => toVisit(row, hours, approvalOn)) };
  }

  async onSite() {
    const rows = await this.prisma.visitorRegistration.findMany({
      where: { status: RegistrationStatus.CHECKED_IN },
      include: registrationInclude,
      orderBy: { checkedInAt: 'asc' },
    });
    const [hours, approvalOn] = await Promise.all([this.validityHours(), this.approvalEnabled()]);
    return { visits: rows.map((row) => toVisit(row, hours, approvalOn)) };
  }

  async issuePass(id: string, actor: AuthUser | null, ip: string) {
    const row = await this.prisma.visitorRegistration.findUnique({
      where: { id },
      include: registrationInclude,
    });
    if (!row) throw new NotFoundException('Registration was not found.');
    if (row.status !== RegistrationStatus.OPEN) {
      throw new BadRequestException('A pass can be printed before check-in.');
    }
    const token = newToken();
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.visitorRegistration.update({
        where: { id: row.id },
        data: { tokenHash: hashToken(token), tokenIssuedAt: new Date() },
        include: registrationInclude,
      });
      await this.audit.record(
        {
          actorUserId: actor?.id ?? null,
          action: 'visitor_pass',
          entityType: 'visitor_registration',
          entityId: next.id,
          metadata: { registrationNo: next.registrationNo },
          ipAddress: ip,
        },
        tx,
      );
      return next;
    });
    return this.passFor(updated, token);
  }

  async lookup(input: CheckVisitDto) {
    const token = cleanToken(input.token ?? '');
    if (!token) throw new BadRequestException('This pass was not found.');
    const row = await this.prisma.visitorRegistration.findUnique({
      where: { tokenHash: hashToken(token) },
      include: registrationInclude,
    });
    if (!row) throw new BadRequestException('This pass was not found.');
    return { visit: toVisit(row, await this.validityHours(), await this.approvalEnabled()) };
  }

  async checkIn(input: CheckVisitDto, actor: AuthUser, ip: string) {
    const row = await this.findVisit(input);
    if (row.status === RegistrationStatus.CHECKED_IN) {
      throw new BadRequestException('This visitor is already checked in.');
    }
    if (row.status === RegistrationStatus.CHECKED_OUT) {
      throw new BadRequestException('This visit is already checked out.');
    }
    const approvalOn = await this.approvalEnabled();
    this.assertApproval(row, approvalOn);
    await this.assertCurrent(row);
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.visitorRegistration.updateMany({
        where: {
          id: row.id,
          status: RegistrationStatus.OPEN,
          ...(approvalOn ? { approvalState: { in: [ApprovalState.NOT_REQUIRED, ApprovalState.APPROVED] } } : {}),
        },
        data: { status: RegistrationStatus.CHECKED_IN, checkedInAt: new Date() },
      });
      if (result.count !== 1) {
        const latest = await tx.visitorRegistration.findUnique({ where: { id: row.id } });
        if (latest) this.assertApproval(latest, approvalOn);
        throw new BadRequestException('This visitor is already checked in.');
      }
      const next = await tx.visitorRegistration.findUniqueOrThrow({
        where: { id: row.id },
        include: registrationInclude,
      });
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'visitor_check_in',
          entityType: 'visitor_registration',
          entityId: next.id,
          metadata: { registrationNo: next.registrationNo },
          ipAddress: ip,
        },
        tx,
      );
      return next;
    });
    return { visit: toVisit(updated, await this.validityHours(), approvalOn) };
  }

  async checkOut(input: CheckVisitDto, actor: AuthUser, ip: string) {
    const row = await this.findVisit(input);
    if (row.status === RegistrationStatus.CHECKED_OUT) {
      throw new BadRequestException('This visit is already checked out.');
    }
    if (row.status !== RegistrationStatus.CHECKED_IN) {
      throw new BadRequestException('This visitor is not checked in.');
    }
    if (input.token?.trim()) await this.assertCurrent(row);
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.visitorRegistration.updateMany({
        where: { id: row.id, status: RegistrationStatus.CHECKED_IN },
        data: { status: RegistrationStatus.CHECKED_OUT, checkedOutAt: new Date() },
      });
      if (result.count !== 1) throw new BadRequestException('This visit is already checked out.');
      const next = await tx.visitorRegistration.findUniqueOrThrow({
        where: { id: row.id },
        include: registrationInclude,
      });
      await this.audit.record(
        {
          actorUserId: actor.id,
          action: 'visitor_check_out',
          entityType: 'visitor_registration',
          entityId: next.id,
          metadata: { registrationNo: next.registrationNo },
          ipAddress: ip,
        },
        tx,
      );
      return next;
    });
    return { visit: toVisit(updated, await this.validityHours(), await this.approvalEnabled()) };
  }

  async passFor(row: RegistrationRow, token: string) {
    const hours = await this.validityHours();
    const location = await this.prisma.systemSetting.findUnique({ where: { key: 'location_name' } });
    return {
      registrationId: row.id,
      registrationNo: row.registrationNo,
      name: row.visitor.name,
      company: row.visitor.company,
      hostName: personName(row.host.firstName, row.host.lastName),
      purpose: row.purpose.isOther ? row.customPurpose : row.purpose.name,
      visitDate: row.visitDate.toISOString().slice(0, 10),
      validUntil: validUntil(row.visitDate, row.arrivalTime, hours).toISOString(),
      locationName: location?.value || 'Head office',
      qrDataUrl: await qrDataUrl(token),
      token,
    };
  }

  private readProof(proof: string | undefined) {
    if (!proof) return '';
    const row = this.visitorProofs.get(proof);
    if (!row || row.expires < Date.now()) {
      this.visitorProofs.delete(proof);
      throw new BadRequestException('Search for your name again.');
    }
    return row.visitorId;
  }

  private async updateProvedVisitor(
    tx: Prisma.TransactionClient,
    visitorId: string,
    data: { name: string; mobile: string; email: string; company: string },
  ) {
    const current = await tx.visitor.findUnique({ where: { id: visitorId } });
    if (!current) throw new BadRequestException('Search for your name again.');
    if (current.mobile !== data.mobile) {
      const clash = await tx.visitor.findUnique({ where: { mobile: data.mobile } });
      if (clash) throw new BadRequestException('That mobile number is already used.');
    }
    return tx.visitor.update({ where: { id: current.id }, data });
  }

  private async reusePhoto(row: RegistrationRow) {
    const previous = await this.prisma.visitorRegistration.findFirst({
      where: { visitorId: row.visitorId, photoFile: { not: null }, NOT: { id: row.id } },
      orderBy: { updatedAt: 'desc' },
    });
    if (!previous?.photoFile) return null;
    const ext = previous.photoFile.endsWith('.png') ? 'png' : 'jpg';
    const fileName = `${row.id}.${ext}`;
    try {
      await copyFile(photoPath(previous.photoFile), photoPath(fileName));
    } catch {
      return null;
    }
    return this.prisma.visitorRegistration.update({
      where: { id: row.id },
      data: { photoFile: fileName },
      include: registrationInclude,
    });
  }

  private guardPublic(ip: string, action: 'hosts' | 'register' | 'lookup') {
    const max = action === 'register' ? 8 : 40;
    const windowMs = action === 'register' ? 15 * 60 * 1000 : 60 * 1000;
    const key = `${action}:${ip || 'unknown'}`;
    const now = Date.now();
    const row = this.publicHits.get(key);
    if (!row || row.resetAt < now) {
      this.publicHits.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }
    row.count += 1;
    if (row.count > max) {
      throw new HttpException('Too many attempts. Wait and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private async findVisit(input: CheckVisitDto) {
    const token = input.token?.trim() ? cleanToken(input.token) : '';
    if (input.token?.trim() && !token) throw new BadRequestException('This pass was not found.');
    const registrationId = input.registrationId ?? '';
    if (token && registrationId) throw new BadRequestException('Enter a pass code or choose a visitor.');
    if (!token && !registrationId) throw new BadRequestException('Enter a pass code or choose a visitor.');
    const row = token
      ? await this.prisma.visitorRegistration.findUnique({
          where: { tokenHash: hashToken(token) },
          include: registrationInclude,
        })
      : await this.prisma.visitorRegistration.findUnique({
          where: { id: registrationId },
          include: registrationInclude,
        });
    if (!row) {
      throw new BadRequestException(token ? 'This pass was not found.' : 'Registration was not found.');
    }
    return row;
  }

  private assertApproval(row: { approvalState: ApprovalState }, approvalOn: boolean) {
    if (!approvalOn) return;
    if (row.approvalState === ApprovalState.PENDING) {
      throw new BadRequestException('This visit is waiting for the host.');
    }
    if (row.approvalState === ApprovalState.REJECTED) {
      throw new BadRequestException('The host rejected this visit.');
    }
  }

  private async approvalEnabled() {
    const setting = await this.prisma.systemSetting.findUnique({ where: { key: HOST_APPROVAL_KEY } });
    return isApprovalOn(setting?.value);
  }

  private async assertCurrent(row: RegistrationRow) {
    const until = validUntil(row.visitDate, row.arrivalTime, await this.validityHours());
    if (Date.now() > until.getTime()) throw new BadRequestException('This pass has expired.');
  }

  private async validityHours() {
    const setting = await this.prisma.systemSetting.findUnique({ where: { key: VALIDITY_KEY } });
    return readValidityHours(setting?.value);
  }

  async photo(id: string) {
    const row = await this.prisma.visitorRegistration.findUnique({ where: { id } });
    if (!row?.photoFile) throw new NotFoundException('Photograph was not found.');
    const ext = row.photoFile.endsWith('.png') ? 'png' : 'jpg';
    return {
      stream: createReadStream(photoPath(row.photoFile)),
      type: ext === 'png' ? 'image/png' : 'image/jpeg',
    };
  }
}

async function nextNumber(tx: Prisma.TransactionClient) {
  const key = 'visitor_registration_seq';
  const current = await tx.systemSetting.findUnique({ where: { key } });
  const next = (current ? Number(current.value) : 1000) + 1;
  if (!Number.isInteger(next)) throw new BadRequestException('The registration number could not be created.');
  await tx.systemSetting.upsert({
    where: { key },
    create: { key, value: String(next) },
    update: { value: String(next) },
  });
  return `VM-${next}`;
}

function toRegistration(row: RegistrationRow) {
  return {
    id: row.id,
    registrationNo: row.registrationNo,
    name: row.visitor.name,
    mobile: row.visitor.mobile,
    email: row.visitor.email,
    company: row.visitor.company,
    purposeId: row.purposeId,
    purposeName: row.purpose.name,
    isOther: row.purpose.isOther,
    customPurpose: row.customPurpose,
    hostEmployeeId: row.hostEmployeeId,
    hostName: [row.host.firstName, row.host.lastName].filter(Boolean).join(' '),
    department: row.department,
    visitorCount: row.visitorCount,
    visitDate: row.visitDate.toISOString().slice(0, 10),
    arrivalTime: row.arrivalTime,
    remarks: row.remarks,
    idProofType: row.idProofType,
    idProofMasked: maskId(row.idProofNumber),
    hasPhoto: Boolean(row.photoFile),
  };
}

function toVisit(row: RegistrationRow, hours: number, approvalOn = false) {
  const until = validUntil(row.visitDate, row.arrivalTime, hours);
  return {
    id: row.id,
    registrationNo: row.registrationNo,
    name: row.visitor.name,
    mobile: row.visitor.mobile,
    company: row.visitor.company,
    hostName: personName(row.host.firstName, row.host.lastName),
    purpose: row.purpose.isOther ? row.customPurpose : row.purpose.name,
    visitDate: row.visitDate.toISOString().slice(0, 10),
    arrivalTime: row.arrivalTime,
    status: row.status,
    checkedInAt: row.checkedInAt?.toISOString() ?? null,
    checkedOutAt: row.checkedOutAt?.toISOString() ?? null,
    validUntil: until.toISOString(),
    expired: Date.now() > until.getTime(),
    needsHost: approvalOn && row.approvalState === ApprovalState.PENDING,
    hostRejected: approvalOn && row.approvalState === ApprovalState.REJECTED,
  };
}

function personName(first: string, last: string) {
  return [first, last].filter(Boolean).join(' ');
}

function maskMobile(mobile: string) {
  if (mobile.length < 6) return '••••';
  return `${mobile.slice(0, 2)}${'•'.repeat(mobile.length - 6)}${mobile.slice(-4)}`;
}

async function photoDataUrl(fileName: string | null | undefined) {
  if (!fileName) return '';
  try {
    const bytes = await readFile(photoPath(fileName));
    const kind = fileName.endsWith('.png') ? 'png' : 'jpeg';
    return `data:image/${kind};base64,${bytes.toString('base64')}`;
  } catch {
    return '';
  }
}

function maskId(value: string) {
  const clean = value.replace(/\s/g, '');
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(clean.length - 4, 8))}${clean.slice(-4)}`;
}

function normalizeMobile(value: string) {
  const digits = value.replace(/\D/g, '');
  const mobile = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(mobile) ? mobile : '';
}

function parseVisitDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Enter the visit date.');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException('Enter the visit date.');
  }
  const today = new Date();
  const todayUtc = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const latest = new Date(todayUtc);
  latest.setUTCFullYear(latest.getUTCFullYear() + 1);
  if (date < todayUtc || date > latest) throw new BadRequestException('Enter a visit date from today onward.');
  return date;
}

function decodePhotoOrThrow(value: string) {
  try {
    return decodePhoto(value);
  } catch {
    throw new BadRequestException('Take a photograph.');
  }
}

function registrationUrl(rawOrigin: string) {
  let parsed: URL;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return '';
  }
  if (parsed.username || parsed.password) return '';
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  const named = webOriginHost();
  const allowed = isPrivateHost(parsed.hostname) || (named !== '' && parsed.hostname === named);
  if (!allowed) return '';
  let host = parsed.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    host = lanHost();
    if (!host) return '';
  }
  const port = parsed.port ? `:${parsed.port}` : '';
  return `${parsed.protocol}//${host}${port}/register`;
}

function webOriginHost() {
  try {
    return new URL(process.env.WEB_ORIGIN ?? 'http://localhost:3000').hostname;
  } catch {
    return '';
  }
}

function isPrivateHost(host: string) {
  if (host === 'localhost' || host === '127.0.0.1') return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  return /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host);
}

function lanHost() {
  const found: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      const family = String(net.family);
      if (family !== 'IPv4' && family !== '4') continue;
      if (net.internal) continue;
      found.push(net.address);
    }
  }
  return (
    found.find((ip) => ip.startsWith('192.168.') || ip.startsWith('10.') || isPrivateHost(ip)) ??
    found[0] ??
    ''
  );
}
