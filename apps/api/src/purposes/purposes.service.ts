import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePurposeDto, UpdatePurposeDto } from './dto/purpose.dto';

@Injectable()
export class PurposesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const rows = await this.prisma.visitPurpose.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    return { purposes: rows.map(toPurpose) };
  }

  async active() {
    const rows = await this.prisma.visitPurpose.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return { purposes: rows.map(toPurpose) };
  }

  async create(input: CreatePurposeDto, actor: AuthUser, ip: string) {
    const name = cleanName(input.name);
    if (name.toLowerCase() === 'other') {
      throw new BadRequestException('Other already exists.');
    }
    const last = await this.prisma.visitPurpose.aggregate({ _max: { sortOrder: true } });
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.visitPurpose.create({
          data: { name, sortOrder: (last._max.sortOrder ?? 0) + 10 },
        });
        await this.audit.record(
          {
            actorUserId: actor.id,
            action: 'purpose_create',
            entityType: 'visit_purpose',
            entityId: created.id,
            metadata: { name },
            ipAddress: ip,
          },
          tx,
        );
        return created;
      });
      return toPurpose(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That purpose already exists.');
      }
      throw error;
    }
  }

  async update(id: string, input: UpdatePurposeDto, actor: AuthUser, ip: string) {
    const existing = await this.prisma.visitPurpose.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Purpose was not found.');
    if (input.name === undefined && input.active === undefined) {
      throw new BadRequestException('Nothing to save.');
    }
    const name = input.name === undefined ? existing.name : cleanName(input.name);
    if (existing.isOther && name.toLowerCase() !== 'other') {
      throw new BadRequestException('Other has to keep its name.');
    }
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.visitPurpose.update({
          where: { id },
          data: {
            name,
            active: input.active === undefined ? existing.active : input.active,
          },
        });
        await this.audit.record(
          {
            actorUserId: actor.id,
            action: 'purpose_update',
            entityType: 'visit_purpose',
            entityId: id,
            metadata: { name: updated.name, active: updated.active },
            ipAddress: ip,
          },
          tx,
        );
        return updated;
      });
      return toPurpose(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That purpose already exists.');
      }
      throw error;
    }
  }
}

function cleanName(value: string) {
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length < 2) throw new BadRequestException('Enter a purpose.');
  return name;
}

function toPurpose(row: { id: string; name: string; isOther: boolean; active: boolean; sortOrder: number }) {
  return {
    id: row.id,
    name: row.name,
    isOther: row.isOther,
    active: row.active,
    sortOrder: row.sortOrder,
  };
}
