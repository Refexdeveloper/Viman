import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ApprovalState, IdProofType, Prisma, RegistrationStatus } from '@prisma/client';
import { randomBytes, randomUUID } from 'crypto';
import { createReadStream } from 'fs';
import { copyFile, readFile } from 'fs/promises';
import { networkInterfaces } from 'os';
import { AuditService } from '../audit/audit.service';
import { HOST_APPROVAL_KEY, isApprovalOn } from '../host-approval';
import { AuthUser } from '../common/auth-user';
import { decryptIdProof, isReplacementIdProof, maskIdProof, sealIdProofFields } from '../common/id-proof-crypto';
import { ID_PROOF_VIEW_KEY, isIdProofViewDecrypted } from '../common/id-proof-settings';
import { maskMobile, normalizeMobile } from '../common/phone';
import { canHost } from '../employees/map-employee';
import { keywordList, LocationsService } from '../locations/locations.service';
import { MailService } from '../mail/mail.service';
import { OtpService } from '../otp/otp.service';
import { PrismaService } from '../prisma/prisma.service';
import { CheckVisitDto, GroupMemberDto, SaveRegistrationDto } from './dto/registration.dto';
import { cleanToken, hashToken, newToken, qrDataUrl, readValidityHours, VALIDITY_KEY, validUntil } from './pass';
import { FaceService } from './face/face.service';
import { StrongFaceSuggestion } from './face/policy';
import { decodePhoto, photoPath, savePhoto } from './photo';
import { decodeSignature, saveSignature, signaturePath } from './signature';

const PAGE_SIZE = 25;
const registrationInclude = {
  visitor: true,
  purpose: true,
  host: true,
  location: true,
} satisfies Prisma.VisitorRegistrationInclude;

type RegistrationRow = Prisma.VisitorRegistrationGetPayload<{ include: typeof registrationInclude }>;
type Photo = ReturnType<typeof decodePhoto>;

type RegistrationData = {
  purposeId: string;
  customPurpose: string;
  hostEmployeeId: string;
  department: string;
  visitorCount: number;
  arrivalTime: string;
  remarks: string;
  idProofType: IdProofType;
  idProofNumber: string;
  idProofName: string;
  locationId: string;
  groupId: string | null;
  isGroupLead: boolean;
  approvalState?: ApprovalState;
  decidedAt?: null;
};

type PhotoGeo = { latitude: number; longitude: number };
type Member = {
  name: string;
  mobile: string;
  email: string;
  company: string;
  photo: Photo | null;
  photoGeo: PhotoGeo | null;
  faceMatchConsent: boolean | undefined;
  signature: ReturnType<typeof decodeSignature> | null;
};

/** Checks the other people in a group. Their count must match visitorCount. */
function readMembers(input: SaveRegistrationDto, lead: { mobile: string; company: string }): Member[] {
  const given: GroupMemberDto[] = input.members ?? [];
  const expected = given.length + 1;
  if (input.visitorCount !== expected) {
    throw new BadRequestException(
      input.visitorCount > expected
        ? 'Add the details of every visitor in the group.'
        : 'The number of visitors does not match the group list.',
    );
  }
  const seen = new Set<string>([lead.mobile]);
  return given.map((entry, index) => {
    const label = `Visitor ${index + 2}`;
    const name = entry.name.trim();
    if (!name) throw new BadRequestException(`${label}: enter the name.`);
    const mobile = normalizeMobile(entry.mobile);
    if (!mobile) throw new BadRequestException(`${label}: enter a valid mobile number.`);
    if (seen.has(mobile)) {
      throw new BadRequestException(`${label}: this mobile number is already used in the group.`);
    }
    seen.add(mobile);
    const email = (entry.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException(`${label}: enter a valid email.`);
    }
    if (!entry.photo?.trim()) throw new BadRequestException(`${label}: take a photograph.`);
    let photo: Photo | null = null;
    let photoGeo: PhotoGeo | null = null;
    if (entry.photo?.trim()) {
      try {
        photo = decodePhoto(entry.photo);
      } catch {
        throw new BadRequestException(`${label}: the photograph could not be read.`);
      }
      photoGeo = optionalPhotoGeo(entry.photoLatitude, entry.photoLongitude, label);
    }
    return {
      name,
      mobile,
      email,
      company: (entry.company ?? '').trim() || lead.company,
      photo,
      photoGeo,
      faceMatchConsent: entry.faceMatchConsent,
      signature: readSignature(entry.signature, label),
    };
  });
}

@Injectable()
export class VisitorsService {
  private readonly publicHits = new Map<string, { count: number; resetAt: number }>();
  private readonly visitorProofs = new Map<string, { visitorId: string; expires: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly locations: LocationsService,
    private readonly mail: MailService,
    private readonly otp: OtpService,
    private readonly faces: FaceService,
  ) {}

  async list(rawPage: number, actor: AuthUser, requestedLocation?: string, board = false) {
    const page = rawPage > 0 ? rawPage : 1;
    const locationId = await this.locations.scope(actor, requestedLocation);
    const { start, end } = activeDayRange();
    const where: Prisma.VisitorRegistrationWhereInput = board
      ? {
          ...(locationId ? { locationId } : {}),
          visitDate: { gte: start, lt: end },
        }
      : {
          status: RegistrationStatus.OPEN,
          ...(locationId ? { locationId } : {}),
        };
    const [total, rows] = await Promise.all([
      this.prisma.visitorRegistration.count({ where }),
      this.prisma.visitorRegistration.findMany({
        where,
        include: registrationInclude,
        orderBy: [{ visitDate: 'desc' }, { createdAt: 'desc' }],
        skip: board ? 0 : (page - 1) * PAGE_SIZE,
        take: board ? 80 : PAGE_SIZE,
      }),
    ]);
    const reveal = await this.proofReveal();
    return { total, page, pageSize: PAGE_SIZE, registrations: rows.map((row) => toRegistration(row, reveal)) };
  }

  async hostsFor(rawQuery: string, actor: AuthUser, requestedLocation?: string) {
    const locationId = await this.locations.require(actor, requestedLocation);
    return this.hosts(rawQuery, locationId);
  }

  /** Active employees at one site who can host a visitor. An empty search still returns the site's hosts. */
  async hosts(rawQuery: string, locationId: string) {
    const q = rawQuery.trim();
    const location = await this.prisma.location.findUnique({ where: { id: locationId } });
    const needles = [...keywordList(location?.matchKeywords), location?.name ?? '']
      .map((item) => item.trim())
      .filter((item) => item.length >= 2);
    const atSite = [
      { locationId },
      ...needles.map((needle) => ({ locationId: null, location: { contains: needle } })),
    ];
    const named =
      q.length >= 1
        ? [
            { employeeCode: { contains: q } },
            { firstName: { contains: q } },
            { lastName: { contains: q } },
            { departmentName: { contains: q } },
          ]
        : [];
    const rows = await this.prisma.employee.findMany({
      where: {
        AND: [
          { employmentStatus: '1' },
          { OR: [{ dateOfExit: null }, { dateOfExit: '' }] },
          { OR: atSite },
          ...(named.length ? [{ OR: named }] : []),
        ],
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: q.length >= 1 ? 20 : 40,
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

  async publicRegisterLink(locationId: string, pageOrigin: string, apiOrigin: string, ip: string) {
    this.guardPublic(ip, 'register-link');
    const id = await this.locations.requirePublic(locationId);
    const location = await this.prisma.location.findUniqueOrThrow({ where: { id } });
    const page = pickDeskOrigin(pageOrigin);
    const api = pickDeskOrigin(apiOrigin);
    const sameHost = page && api && safeHost(page) !== '' && safeHost(page) === safeHost(api);
    const url = page && api
      ? sameHost
        ? `${page}/?location=${encodeURIComponent(location.code.toLowerCase())}`
        : `${page}/?location=${encodeURIComponent(location.code.toLowerCase())}&api=${encodeURIComponent(api)}`
      : '';
    return {
      url,
      locationName: location.name,
      locationCode: location.code,
      qrDataUrl: url ? await qrDataUrl(url) : '',
    };
  }

  async phoneInvite(rawOrigin: string, actor: AuthUser, requestedLocation?: string) {
    const locationId = await this.locations.require(actor, requestedLocation);
    const location = await this.prisma.location.findUniqueOrThrow({ where: { id: locationId } });
    const url = registrationUrl(location.code, rawOrigin);
    return {
      url,
      locationName: location.name,
      locationCode: location.code,
      /** Same host as the QR, via Next `/backend` proxy — phones need only the web address. */
      apiBase: url ? apiBaseFromRegistrationUrl(url) : '',
      qrDataUrl: url ? await qrDataUrl(url) : '',
    };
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

  async publicHosts(query: string, locationId: string | undefined, ip: string) {
    this.guardPublic(ip, 'hosts');
    return this.hosts(query, await this.locations.requirePublic(locationId));
  }

  async publicVisitorSearch(rawQuery: string, ip: string) {
    this.guardPublic(ip, 'lookup');
    const mobile = normalizeMobile(rawQuery);
    if (!mobile) return { visitors: [] };
    const rows = await this.prisma.visitor.findMany({
      where: { mobile },
      orderBy: [{ name: 'asc' }],
      take: 20,
      select: { id: true, name: true, mobile: true },
    });
    return {
      visitors: rows.map((row) => ({
        id: row.id,
        name: row.name,
        mobileMasked: maskMobile(row.mobile),
        /** True when the search was the visitor's full mobile, so the client can unlock details without a second confirm. */
        mobileMatch: !!mobile && row.mobile === mobile,
      })),
    };
  }

  /**
   * Staff lookup for a returning visitor. Name or mobile; details are shown in full
   * because reception already sees the person at the desk.
   */
  async findVisitors(rawQuery: string, actor: AuthUser) {
    if (!actor.permissions.has('visitors.create') && !actor.permissions.has('visitors.view')) {
      return { visitors: [] };
    }
    const q = rawQuery.trim();
    if (q.length < 2) return { visitors: [] };
    const mobile = normalizeMobile(q);
    const digits = q.replace(/\D/g, '');
    const rows = await this.prisma.visitor.findMany({
      where: mobile
        ? { mobile }
        : digits.length >= 4
          ? { OR: [{ name: { contains: q } }, { mobile: { contains: digits } }] }
          : { name: { contains: q } },
      orderBy: [{ name: 'asc' }],
      take: 20,
    });
    const visitors = await Promise.all(
      rows.map(async (visitor) => {
        const latest = await this.prisma.visitorRegistration.findFirst({
          where: { visitorId: visitor.id },
          orderBy: [{ visitDate: 'desc' }, { createdAt: 'desc' }],
          include: { host: true },
        });
        const photoRow = latest?.photoFile
          ? { id: latest.id, photoFile: latest.photoFile }
          : await this.prisma.visitorRegistration.findFirst({
              where: { visitorId: visitor.id, photoFile: { not: null } },
              orderBy: { updatedAt: 'desc' },
              select: { id: true, photoFile: true },
            });
        return {
          id: visitor.id,
          name: visitor.name,
          mobile: visitor.mobile,
          email: visitor.email,
          personalEmail: visitor.personalEmail,
          company: visitor.company,
          photoRegistrationId: photoRow?.id ?? null,
          photo: await photoDataUrl(photoRow?.photoFile),
          purposeId: latest?.purposeId ?? '',
          customPurpose: latest?.customPurpose ?? '',
          hostEmployeeId: latest?.hostEmployeeId ?? '',
          hostName: latest ? personName(latest.host.firstName, latest.host.lastName) : '',
          department: latest?.department ?? '',
          arrivalTime: latest?.arrivalTime ?? '',
          idProofType: latest?.idProofType ?? '',
          idProofNumber: latest ? decryptIdProof(latest.idProofNumber) : '',
          idProofName: latest ? decryptIdProof(latest.idProofName) : '',
        };
      }),
    );
    return { visitors };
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
        personalEmail: visitor.personalEmail,
        company: visitor.company,
        photo: await photoDataUrl(photoRow?.photoFile),
      },
      visit: open
        ? {
            locationId: open.locationId,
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

  /**
   * A photograph can fill a returning visit when the match is strong.
   * A weak match is not returned. Nothing is checked in.
   */
  async publicFaceMatch(photo: string, locationId: string, ip: string) {
    this.guardPublic(ip, 'face');
    const locationIdChecked = await this.locations.requirePublic(locationId);
    const result = await this.faces.suggest(photo, locationIdChecked, null, ip);
    const strong = result.suggestions.filter((item): item is StrongFaceSuggestion => item.band === 'strong' && item.canConfirm && item.autoCheckIn === false);
    if (strong.length === 1) {
      const filled = await this.publicVisitorMatch(strong[0].visitorId, strong[0].mobile, ip);
      return { ...filled, band: 'strong' as const, note: 'Details filled from the strong match. A face match does not check anyone in.' };
    }
    return {
      note: strong.length > 1 ? 'More than one person matches. Choose the visitor.' : result.note,
      choices: strong.map((item) => ({
        visitorId: item.visitorId,
        name: item.name,
        mobile: item.mobile,
        mobileMasked: maskMobile(item.mobile),
        band: item.band,
        canConfirm: true as const,
        autoCheckIn: false as const,
      })),
    };
  }

  async publicSave(input: SaveRegistrationDto, ip: string) {
    this.guardPublic(ip, 'register');
    // A visitor can save only after the code they typed matches the one that was sent.
    this.otp.assertMatches(input.mobileProof, input.mobile, input.email, input.otp);
    const result = await this.save(input, null, ip, 'phone');
    this.otp.forget(input.mobileProof);
    const pass = result.pass ?? (await this.issuePass(result.registration.id, null, ip));
    const members = await Promise.all(
      result.members.map(async (member) => ({
        ...member,
        pass: member.pass ?? (await this.issuePass(member.registration.id, null, ip)),
      })),
    );
    return { ...result, pass, members };
  }

  /**
   * Saves one visit. When visitorCount is more than 1, `members` holds the other
   * people in the group. Every person gets their own registration, number, and pass,
   * and all of them share one groupId.
   */
  async save(input: SaveRegistrationDto, actor: AuthUser | null, ip: string, channel: 'desk' | 'phone' = 'desk') {
    this.otp.assertMatches(input.mobileProof, input.mobile, input.email, input.otp);
    const locationId = actor
      ? await this.locations.require(actor, input.locationId)
      : await this.locations.requirePublic(input.locationId);
    const mobile = normalizeMobile(input.mobile);
    if (!mobile) throw new BadRequestException('Enter a valid mobile number.');
    const email = input.email.trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Enter a valid mail id.');
    const personalEmail = (input.personalEmail ?? '').trim().toLowerCase();
    if (personalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personalEmail)) {
      throw new BadRequestException('Enter a valid personal email.');
    }
    const visitDate = parseVisitDate(input.visitDate);
    const arrivalTime = input.arrivalTime.trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(arrivalTime)) throw new BadRequestException('Enter the arrival time.');
    const name = input.name.trim();
    const company = input.company.trim();
    if (!name) throw new BadRequestException('Enter the visitor name.');
    if (!company) throw new BadRequestException('Enter the company.');
    const remarks = (input.remarks ?? '').trim();
    const acceptedProofs = new Set(['DRIVING_LICENCE', 'PAN_CARD', 'VOTER_ID']);
    const submittedId = (input.idProofNumber ?? '').trim();
    const submittedProofName = (input.idProofName ?? '').trim();
    const hasProof = Boolean(input.idProofType || submittedId || submittedProofName);
    if (hasProof) {
      if (!input.idProofType || !acceptedProofs.has(input.idProofType)) {
        throw new BadRequestException('Choose a Driving Licence, PAN Card, or Election Voter ID.');
      }
      if (submittedId.length < 4 || submittedId.length > 30) throw new BadRequestException('Enter the ID proof number.');
      if (/^\d{12}$/.test(submittedId.replace(/\D/g, ''))) throw new BadRequestException('Aadhaar is not accepted.');
      if (!submittedProofName) throw new BadRequestException('Enter the name on the ID proof.');
    }
    const members = readMembers(input, { mobile, company });

    const [purpose, host] = await Promise.all([
      this.prisma.visitPurpose.findUnique({ where: { id: input.purposeId } }),
      this.prisma.employee.findUnique({ where: { id: input.hostEmployeeId } }),
    ]);
    if (!purpose || !purpose.active) throw new BadRequestException('Choose a purpose.');
    const customPurpose = (input.customPurpose ?? '').trim();
    if (purpose.isOther && customPurpose.length < 2) throw new BadRequestException('Enter the purpose.');
    if (!host || !canHost(host)) throw new BadRequestException('Choose a host who is active.');
    if (host.locationId !== locationId) throw new BadRequestException('Choose a host who works at this location.');
    const department = host.departmentName || host.departmentCode;
    if (!department) throw new BadRequestException('Choose a host with a department.');

    const photo = input.photo?.trim() ? decodePhotoOrThrow(input.photo) : null;
    const photoGeo = photo ? optionalPhotoGeo(input.photoLatitude, input.photoLongitude) : null;
    const replacingId = isReplacementIdProof(submittedId);
    const approvalOn = await this.approvalEnabled();
    const approvalUpdate = approvalOn ? { approvalState: ApprovalState.PENDING, decidedAt: null } : {};

    const proofVisitorId = this.readProof(input.proof);
    const saved = await this.prisma.$transaction(async (tx) => {
      const write = async (
        visitorId: string,
        existing: RegistrationRow | null,
        data: RegistrationData,
        token: string,
      ) => {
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
              metadata: { registrationNo: updated.registrationNo, continued: true, channel, locationId },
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
            visitorId,
            visitDate,
            status: RegistrationStatus.OPEN,
            tokenHash: hashToken(token),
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
            metadata: { registrationNo, continued: false, channel, locationId },
            ipAddress: ip,
          },
          tx,
        );
        return { row: created, continued: false, token: token as string | null };
      };

      const visitor = proofVisitorId
        ? await this.updateProvedVisitor(tx, proofVisitorId, { name, mobile, email, personalEmail, company })
        : await tx.visitor.upsert({
            where: { mobile },
            create: { name, mobile, email, personalEmail, company },
            update: { name, email, personalEmail, company },
          });
      const existing = await tx.visitorRegistration.findFirst({
        where: { visitorId: visitor.id, visitDate, locationId, status: RegistrationStatus.OPEN },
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

      // Editing one person of an existing group (no member list) keeps them in that group.
      const groupId =
        members.length > 0
          ? existing?.groupId ?? randomUUID()
          : existing && !existing.isGroupLead
            ? existing.groupId
            : null;
      const shared = {
        purposeId: purpose.id,
        customPurpose: purpose.isOther ? customPurpose : '',
        hostEmployeeId: host.id,
        department,
        visitorCount: input.visitorCount,
        arrivalTime,
        remarks,
        locationId,
        groupId,
        ...approvalUpdate,
      };
      const lead = await write(
        visitor.id,
        existing,
        {
          ...shared,
          isGroupLead: members.length > 0,
          idProofType: (input.idProofType as IdProofType | undefined) ?? existing?.idProofType ?? IdProofType.OTHER,
          // Encrypt-on-write: new number + proof name are AES-GCM when the key is set. Legacy plaintext stays until replaced.
          ...sealIdProofFields(
            submittedId,
            submittedProofName,
            existing?.idProofNumber ?? '',
            existing?.idProofName ?? '',
          ),
        },
        newToken(),
      );

      const others: {
        row: RegistrationRow;
        continued: boolean;
        token: string | null;
        photo: Photo | null;
        photoGeo: PhotoGeo | null;
        faceMatchConsent: boolean | undefined;
        signature: ReturnType<typeof decodeSignature> | null;
      }[] = [];
      for (const member of members) {
        const memberVisitor = await tx.visitor.upsert({
          where: { mobile: member.mobile },
          create: { name: member.name, mobile: member.mobile, email: member.email, company: member.company },
          update: { name: member.name, company: member.company, ...(member.email ? { email: member.email } : {}) },
        });
        const memberExisting = await tx.visitorRegistration.findFirst({
          where: { visitorId: memberVisitor.id, visitDate, locationId, status: RegistrationStatus.OPEN },
          include: registrationInclude,
        });
        const written = await write(
          memberVisitor.id,
          memberExisting,
          {
            ...shared,
            isGroupLead: false,
            idProofType: memberExisting?.idProofType ?? IdProofType.OTHER,
            idProofNumber: memberExisting?.idProofNumber ?? '',
            idProofName: memberExisting?.idProofName ?? '',
          },
          newToken(),
        );
        others.push({
          ...written,
          photo: member.photo,
          photoGeo: member.photoGeo,
          faceMatchConsent: member.faceMatchConsent,
          signature: member.signature,
        });
      }
      return { lead, others };
    });

    let leadRow = saved.lead.row;
    if (photo) {
      try {
        const fileName = await savePhoto(leadRow.id, photo);
        leadRow = await this.prisma.visitorRegistration.update({
          where: { id: leadRow.id },
          data: photoUpdate(fileName, photoGeo),
          include: registrationInclude,
        });
      } catch {
        throw new BadRequestException('The photograph could not be saved.');
      }
    } else if (proofVisitorId && !leadRow.photoFile) {
      const reused = await this.reusePhoto(leadRow);
      if (reused) leadRow = reused;
    }
    leadRow = await this.storeSignature(leadRow, input.signature);
    const leadFace = await this.rememberFace(leadRow, photo, input.faceMatchConsent, actor, ip);
    if (input.proof) this.visitorProofs.delete(input.proof);

    const reveal = await this.proofReveal();
    const memberResults: {
      registration: ReturnType<typeof toRegistration>;
      pass: Awaited<ReturnType<VisitorsService['passFor']>> | null;
    }[] = [];
    const savedRows: { row: RegistrationRow; continued: boolean }[] = [{ row: leadRow, continued: saved.lead.continued }];
    for (const other of saved.others) {
      let row = other.row;
      if (other.photo) {
        try {
          const fileName = await savePhoto(row.id, other.photo);
          row = await this.prisma.visitorRegistration.update({
            where: { id: row.id },
            data: photoUpdate(fileName, other.photoGeo),
            include: registrationInclude,
          });
        } catch {
          throw new BadRequestException('The photograph could not be saved.');
        }
      }
      row = await this.storeSignature(row, other.signature);
      await this.rememberFace(row, other.photo, other.faceMatchConsent, actor, ip);
      savedRows.push({ row, continued: other.continued });
      memberResults.push({
        registration: toRegistration(row, reveal),
        pass: other.token ? await this.passFor(row, other.token) : null,
      });
    }

    const pass = saved.lead.token ? await this.passFor(leadRow, saved.lead.token) : null;

    // Tell the host and the Front Desk about people who are newly registered. Not awaited:
    // a mail problem must never hold up or fail a registration.
    const fresh = savedRows.filter((item) => !item.continued).map((item) => item.row);
    if (fresh.length > 0) {
      const first = fresh[0];
      void this.mail.notifyRegistration({
        locationName: first.location.name,
        channel,
        visitDate: first.visitDate.toISOString().slice(0, 10),
        arrivalTime: first.arrivalTime,
        purpose: first.purpose.isOther ? first.customPurpose : first.purpose.name,
        company: first.visitor.company,
        remarks: first.remarks,
        hostName: personName(first.host.firstName, first.host.lastName),
        hostEmail: first.host.email,
        visitors: fresh.map((row) => ({
          name: row.visitor.name,
          mobile: row.visitor.mobile,
          registrationNo: row.registrationNo,
        })),
      });
    }

    return {
      continued: saved.lead.continued,
      registration: toRegistration(leadRow, reveal),
      pass,
      members: memberResults,
      face: leadFace,
    };
  }

  /**
   * Staff-only returning-visitor suggestion. A strong match is confirmed on the form.
   * Check-in stays on the pass token or registration id; this method does not change visit status.
   */
  async suggestFace(
    input: { photo: string; locationId: string; faceMatchConsent: true },
    actor: AuthUser,
    ip: string,
  ) {
    const locationId = await this.locations.require(actor, input.locationId);
    return this.faces.suggest(input.photo, locationId, actor.id, ip);
  }

  private rememberFace(
    row: RegistrationRow,
    photo: Photo | null,
    consent: boolean | undefined,
    actor: AuthUser | null,
    ip: string,
  ) {
    return this.faces.apply({
      registrationId: row.id,
      registrationNo: row.registrationNo,
      visitorId: row.visitorId,
      locationId: row.locationId,
      photo,
      photoFile: row.photoFile,
      idProofType: row.idProofType,
      consent,
      actorUserId: actor?.id ?? null,
      ip,
    });
  }

  async search(rawQuery: string, actor: AuthUser, requestedLocation?: string) {
    const q = rawQuery.trim();
    if (q.length < 2) return { visits: [] };
    const locationId = await this.locations.scope(actor, requestedLocation);
    const contains = { contains: q };
    const digits = q.replace(/\D/g, '');
    const rows = await this.prisma.visitorRegistration.findMany({
      where: {
        ...(locationId ? { locationId } : {}),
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

  async onSite(actor: AuthUser, requestedLocation?: string) {
    const locationId = await this.locations.scope(actor, requestedLocation);
    const rows = await this.prisma.visitorRegistration.findMany({
      where: { status: RegistrationStatus.CHECKED_IN, ...(locationId ? { locationId } : {}) },
      include: registrationInclude,
      orderBy: { checkedInAt: 'asc' },
    });
    const [hours, approvalOn] = await Promise.all([this.validityHours(), this.approvalEnabled()]);
    return { visits: rows.map((row) => toVisit(row, hours, approvalOn)) };
  }

  /** The visitor ID already issued. Does not replace the printed pass. */
  async viewPass(id: string, actor: AuthUser) {
    const row = await this.prisma.visitorRegistration.findUnique({
      where: { id },
      include: registrationInclude,
    });
    if (!row || !this.locations.canSee(actor, row.locationId)) {
      throw new NotFoundException('Registration was not found.');
    }
    return this.passFor(row, row.registrationNo);
  }

  async issuePass(id: string, actor: AuthUser | null, ip: string) {
    const row = await this.prisma.visitorRegistration.findUnique({
      where: { id },
      include: registrationInclude,
    });
    if (!row || (actor && !this.locations.canSee(actor, row.locationId))) {
      throw new NotFoundException('Registration was not found.');
    }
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

  async lookup(input: CheckVisitDto, actor: AuthUser) {
    const token = cleanToken(input.token ?? '');
    if (!token) throw new BadRequestException('This pass was not found.');
    const row = await this.prisma.visitorRegistration.findUnique({
      where: { tokenHash: hashToken(token) },
      include: registrationInclude,
    });
    // A pass from another site is reported as not found so its existence is not revealed.
    if (!row || !this.locations.canSee(actor, row.locationId)) {
      throw new BadRequestException('This pass was not found.');
    }
    return { visit: toVisit(row, await this.validityHours(), await this.approvalEnabled()) };
  }

  /**
   * Check-in is the pass token or the registration id. A face suggestion is not accepted here,
   * including a weak match.
   */
  async checkIn(input: CheckVisitDto, actor: AuthUser, ip: string) {
    const row = await this.findVisit(input, actor);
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
    const row = await this.findVisit(input, actor);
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
    return {
      registrationId: row.id,
      registrationNo: row.registrationNo,
      name: row.visitor.name,
      company: row.visitor.company,
      mobile: row.visitor.mobile,
      email: row.visitor.email || row.visitor.personalEmail || '',
      hostName: personName(row.host.firstName, row.host.lastName),
      departmentName: row.host.departmentName,
      purpose: row.purpose.isOther ? row.customPurpose : row.purpose.name,
      visitDate: row.visitDate.toISOString().slice(0, 10),
      arrivalTime: row.arrivalTime,
      validUntil: validUntil(row.visitDate, row.arrivalTime, hours).toISOString(),
      locationName: row.location.name,
      qrDataUrl: await qrDataUrl(token),
      photo: await photoDataUrl(row.photoFile),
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
    data: { name: string; mobile: string; email: string; personalEmail: string; company: string },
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
    const previousGeo = photoGeoFromRow(previous);
    return this.prisma.visitorRegistration.update({
      where: { id: row.id },
      data: previousGeo
        ? photoUpdate(fileName, previousGeo)
        : { photoFile: fileName },
      include: registrationInclude,
    });
  }

  private guardPublic(ip: string, action: 'hosts' | 'register' | 'lookup' | 'register-link' | 'face') {
    const max = action === 'register' ? 8 : action === 'face' ? 12 : 40;
    const windowMs = action === 'register' || action === 'face' ? 15 * 60 * 1000 : 60 * 1000;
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

  private async findVisit(input: CheckVisitDto, actor: AuthUser) {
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
    if (!row || !this.locations.canSee(actor, row.locationId)) {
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

  /** When false (default), APIs never return decrypted ID proof number/name. */
  private async proofReveal() {
    const setting = await this.prisma.systemSetting.findUnique({ where: { key: ID_PROOF_VIEW_KEY } });
    return isIdProofViewDecrypted(setting?.value);
  }

  private async assertCurrent(row: RegistrationRow) {
    const until = validUntil(row.visitDate, row.arrivalTime, await this.validityHours());
    if (Date.now() > until.getTime()) throw new BadRequestException('This pass has expired.');
  }

  private async validityHours() {
    const setting = await this.prisma.systemSetting.findUnique({ where: { key: VALIDITY_KEY } });
    return readValidityHours(setting?.value);
  }

  async signature(id: string, actor: AuthUser) {
    const row = await this.prisma.visitorRegistration.findUnique({ where: { id } });
    if (!row?.signatureFile || !this.locations.canSee(actor, row.locationId)) {
      throw new NotFoundException('Signature was not found.');
    }
    return {
      stream: createReadStream(signaturePath(row.signatureFile)),
      type: 'image/png',
    };
  }

  private async storeSignature(row: RegistrationRow, signature: string | { bytes: Buffer } | null | undefined) {
    const file = typeof signature === 'string' ? readSignature(signature, 'Signature') : signature;
    if (!file) return row;
    try {
      const fileName = await saveSignature(row.id, file);
      return await this.prisma.visitorRegistration.update({
        where: { id: row.id },
        data: { signatureFile: fileName },
        include: registrationInclude,
      });
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('The signature could not be saved.');
    }
  }

  async photo(id: string, actor: AuthUser) {
    const row = await this.prisma.visitorRegistration.findUnique({ where: { id } });
    if (!row?.photoFile || !this.locations.canSee(actor, row.locationId)) {
      throw new NotFoundException('Photograph was not found.');
    }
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
  return `VIS-${String(next).padStart(6, '0')}`;
}

function toRegistration(row: RegistrationRow, revealProof = false) {
  const masked = maskIdProof(row.idProofNumber);
  const proof: {
    idProofType: IdProofType;
    idProofMasked: string;
    idProofNumber?: string;
    idProofName?: string;
  } = {
    idProofType: row.idProofType,
    idProofMasked: masked,
  };
  if (revealProof) {
    proof.idProofNumber = decryptIdProof(row.idProofNumber);
    proof.idProofName = decryptIdProof(row.idProofName);
  }
  return {
    id: row.id,
    registrationNo: row.registrationNo,
    name: row.visitor.name,
    mobile: row.visitor.mobile,
    email: row.visitor.email,
    personalEmail: row.visitor.personalEmail,
    company: row.visitor.company,
    locationId: row.locationId,
    locationName: row.location.name,
    groupId: row.groupId,
    isGroupLead: row.isGroupLead,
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
    ...proof,
    hasPhoto: Boolean(row.photoFile),
    hasSignature: Boolean(row.signatureFile),
    status: row.status,
    printed: row.tokenIssuedAt != null,
    ...(() => {
      const geo = photoGeoFromRow(row);
      return geo
        ? { photoLatitude: geo.latitude, photoLongitude: geo.longitude }
        : { photoLatitude: null as number | null, photoLongitude: null as number | null };
    })(),
  };
}

/** Prisma client may lag until `prisma generate` after adding photo lat/long columns. */
function photoUpdate(fileName: string, geo: PhotoGeo | null): Prisma.VisitorRegistrationUpdateInput {
  return {
    photoFile: fileName,
    photoLatitude: geo?.latitude ?? null,
    photoLongitude: geo?.longitude ?? null,
  } as Prisma.VisitorRegistrationUpdateInput;
}

/** A phone on plain HTTP cannot read GPS. The photograph is still stored. */
function optionalPhotoGeo(
  latitude: number | undefined,
  longitude: number | undefined,
  label = 'Photograph',
): PhotoGeo | null {
  if (latitude == null && longitude == null) return null;
  return readPhotoGeo(latitude, longitude, label);
}

function photoGeoFromRow(row: object): PhotoGeo | null {
  const data = row as { photoLatitude?: number | null; photoLongitude?: number | null };
  if (typeof data.photoLatitude !== 'number' || typeof data.photoLongitude !== 'number') return null;
  if (!Number.isFinite(data.photoLatitude) || !Number.isFinite(data.photoLongitude)) return null;
  return { latitude: data.photoLatitude, longitude: data.photoLongitude };
}

function toVisit(row: RegistrationRow, hours: number, approvalOn = false) {
  const until = validUntil(row.visitDate, row.arrivalTime, hours);
  return {
    id: row.id,
    registrationNo: row.registrationNo,
    name: row.visitor.name,
    mobile: row.visitor.mobile,
    company: row.visitor.company,
    locationName: row.location.name,
    groupId: row.groupId,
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

/** Calendar day at the site. The reception board only includes visits for this day. */
function activeDayRange() {
  const label = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const start = new Date(`${label}T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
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

function readSignature(value: string | undefined, label: string) {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  try {
    return decodeSignature(raw);
  } catch {
    throw new BadRequestException(`${label}: the signature could not be read. Sign in the box again.`);
  }
}

function decodePhotoOrThrow(value: string) {
  try {
    return decodePhoto(value);
  } catch {
    throw new BadRequestException('Take a photograph.');
  }
}

function readPhotoGeo(
  latitude: number | undefined,
  longitude: number | undefined,
  label = 'Photograph',
): PhotoGeo {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new BadRequestException(
      `${label}: allow location so latitude and longitude can be stored with the photograph.`,
    );
  }
  return { latitude, longitude };
}

/**
 * Phone registration QR target.
 * Prefer PUBLIC_WEB_ORIGIN / WEB_ORIGIN when they are a reachable (non-loopback) host so
 * hosting works without desk-on-localhost / ngrok hassle. Otherwise use the desk browser
 * origin, rewriting localhost → LAN IP for same-Wi‑Fi phones.
 */
function registrationUrl(locationCode: string, deskOrigin: string) {
  const preferred =
    pickPublicOrigin(process.env.PUBLIC_WEB_ORIGIN) ||
    pickPublicOrigin(process.env.WEB_ORIGIN) ||
    pickDeskOrigin(deskOrigin);
  if (!preferred) return '';
  return `${preferred}/register?location=${encodeURIComponent(locationCode.toLowerCase())}`;
}

function apiBaseFromRegistrationUrl(registrationUrlValue: string) {
  try {
    const parsed = new URL(registrationUrlValue);
    return `${parsed.origin}/backend`;
  } catch {
    return '';
  }
}

function pickPublicOrigin(raw: string | undefined) {
  const value = (raw ?? '').trim().split(',')[0]?.trim() ?? '';
  if (!value) return '';
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return '';
  }
  if (parsed.username || parsed.password) return '';
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return '';
  return parsed.origin;
}

function safeHost(raw: string) {
  try {
    return new URL(raw).host.toLowerCase();
  } catch {
    return '';
  }
}

function pickDeskOrigin(rawOrigin: string) {
  let parsed: URL;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return '';
  }
  if (parsed.username || parsed.password) return '';
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  let host = parsed.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    host = lanHost();
    if (!host) return '';
  }
  const port = parsed.port ? `:${parsed.port}` : '';
  return `${parsed.protocol}//${host}${port}`;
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
