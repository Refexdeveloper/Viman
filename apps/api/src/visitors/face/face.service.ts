import { BadRequestException, Injectable } from '@nestjs/common';
import { IdProofType } from '@prisma/client';
import { readFile } from 'fs/promises';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { decodePhoto, photoPath } from '../photo';
import { decryptEmbedding, encryptEmbedding, faceKeyConfigured } from './crypto';
import { embedPhoto } from './embed';
import {
  FACE_DIMENSIONS,
  FACE_MODEL_ID,
  FACE_PURPOSE,
  FACE_SCAN_LIMIT,
  type FaceGalleryHit,
  type FaceSuggestion,
  bestPerVisitor,
  cosine,
  faceAuditMetadata,
  isInLocationWindow,
  planFaceWrite,
  retentionDays,
  toPublicSuggestion,
} from './policy';

type PhotoBytes = { bytes: Buffer; ext: 'jpg' | 'png' };

export type FaceApplyInput = {
  registrationId: string;
  registrationNo: string;
  visitorId: string;
  locationId: string;
  photo: PhotoBytes | null;
  photoFile: string | null;
  idProofType: IdProofType;
  consent: boolean | undefined;
  actorUserId: string | null;
  ip: string;
};

@Injectable()
export class FaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Stores or removes the embedding for one registration.
   * The registration save has already succeeded; a face failure does not roll it back.
   */
  async apply(input: FaceApplyInput): Promise<{ stored: boolean; reason: string | null }> {
    try {
      await this.purgeExpired();
    } catch {
      // The next save or suggest sweeps again.
    }
    const plan = planFaceWrite({
      hasNewPhoto: Boolean(input.photo),
      hasStoredPhoto: Boolean(input.photoFile),
      consent: input.consent,
    });
    try {
      if (input.idProofType === IdProofType.AADHAAR_CARD) {
        await this.deleteEmbedding(input);
        return { stored: false, reason: 'Face matching is not used with Aadhaar.' };
      }
      if (plan.action === 'skip') return { stored: false, reason: null };
      if (plan.action === 'delete') {
        await this.deleteEmbedding(input);
        return { stored: false, reason: null };
      }
    } catch {
      return { stored: false, reason: null };
    }
    if (!faceKeyConfigured()) {
      return { stored: false, reason: 'Face matching is not stored until FACE_EMBEDDING_KEY is set.' };
    }
    try {
      const photo = input.photo ?? (await this.readStored(input.photoFile));
      if (!photo) return { stored: false, reason: 'Take a photograph before face matching.' };
      const vector = embedPhoto(photo);
      const cipher = encryptEmbedding(vector);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + retentionDays() * 24 * 60 * 60 * 1000);
      await this.prisma.visitorFaceEmbedding.upsert({
        where: { registrationId: input.registrationId },
        create: {
          registrationId: input.registrationId,
          visitorId: input.visitorId,
          locationId: input.locationId,
          cipher,
          model: FACE_MODEL_ID,
          dimensions: FACE_DIMENSIONS,
          purpose: FACE_PURPOSE,
          consentedAt: now,
          expiresAt,
        },
        update: {
          visitorId: input.visitorId,
          locationId: input.locationId,
          cipher,
          model: FACE_MODEL_ID,
          dimensions: FACE_DIMENSIONS,
          purpose: FACE_PURPOSE,
          consentedAt: now,
          expiresAt,
        },
      });
      await this.audit.record({
        actorUserId: input.actorUserId,
        action: 'face_embedding_store',
        entityType: 'visitor_registration',
        entityId: input.registrationId,
        metadata: faceAuditMetadata({
          registrationNo: input.registrationNo,
          model: FACE_MODEL_ID,
          purpose: FACE_PURPOSE,
          stored: true,
          retentionDays: retentionDays(),
        }),
        ipAddress: input.ip,
      });
      return { stored: true, reason: null };
    } catch {
      return { stored: false, reason: 'The photograph could not be used for face matching.' };
    }
  }

  /** Compares a photograph with consented embeddings at one location. Does not store the probe or check anyone in. */
  async suggest(photoDataUrl: string, locationId: string, actorUserId: string | null, ip: string) {
    try {
      await this.purgeExpired();
    } catch {
      // Matching still uses rows that have not expired.
    }
    let photo: PhotoBytes;
    try {
      photo = decodePhoto(photoDataUrl);
    } catch {
      throw new BadRequestException('The photograph could not be read.');
    }
    if (!faceKeyConfigured()) {
      await this.auditSuggest(actorUserId, locationId, ip, 0, 0);
      return this.emptySuggest('Face matching storage is not configured.');
    }
    let vector: number[];
    try {
      vector = embedPhoto(photo);
    } catch {
      throw new BadRequestException('The photograph could not be used for face matching.');
    }
    const now = new Date();
    const rows = await this.prisma.visitorFaceEmbedding.findMany({
      where: { locationId, purpose: FACE_PURPOSE, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      take: FACE_SCAN_LIMIT,
      select: {
        registrationId: true,
        visitorId: true,
        locationId: true,
        cipher: true,
        model: true,
        dimensions: true,
        createdAt: true,
        expiresAt: true,
        registration: {
          select: {
            registrationNo: true,
            idProofType: true,
            visitor: {
              select: { name: true, mobile: true, email: true, personalEmail: true, company: true },
            },
          },
        },
      },
    });
    const hits: FaceGalleryHit[] = [];
    for (const row of rows) {
      if (!isInLocationWindow(row, locationId, now)) continue;
      if (row.registration.idProofType === IdProofType.AADHAAR_CARD) continue;
      if (row.model !== FACE_MODEL_ID || row.dimensions !== FACE_DIMENSIONS) continue;
      const stored = decryptEmbedding(row.cipher);
      if (!stored) continue;
      hits.push({
        visitorId: row.visitorId,
        registrationId: row.registrationId,
        registrationNo: row.registration.registrationNo,
        name: row.registration.visitor.name,
        mobile: row.registration.visitor.mobile,
        email: row.registration.visitor.email,
        personalEmail: row.registration.visitor.personalEmail,
        company: row.registration.visitor.company,
        score: cosine(vector, stored),
      });
    }
    const suggestions: FaceSuggestion[] = [];
    for (const hit of bestPerVisitor(hits)) {
      const suggestion = toPublicSuggestion(hit);
      if (suggestion && suggestion.autoCheckIn === false) suggestions.push(suggestion);
    }
    const strong = suggestions.filter((item) => item.band === 'strong').length;
    await this.auditSuggest(actorUserId, locationId, ip, strong, suggestions.length - strong);
    return {
      model: FACE_MODEL_ID,
      purpose: FACE_PURPOSE,
      retentionDays: retentionDays(),
      autoCheckIn: false as const,
      suggestions,
      note: suggestions.length
        ? 'Confirm a strong match before using those details. A face match does not check anyone in.'
        : 'No returning visitor at this location in the retention window.',
    };
  }

  private emptySuggest(note: string) {
    return {
      model: FACE_MODEL_ID,
      purpose: FACE_PURPOSE,
      retentionDays: retentionDays(),
      autoCheckIn: false as const,
      suggestions: [] as FaceSuggestion[],
      note,
    };
  }

  private async auditSuggest(actorUserId: string | null, locationId: string, ip: string, strong: number, weak: number) {
    await this.audit.record({
      actorUserId,
      action: 'face_suggest',
      entityType: 'location',
      entityId: locationId,
      metadata: faceAuditMetadata({
        locationId,
        model: FACE_MODEL_ID,
        purpose: FACE_PURPOSE,
        strong,
        weak,
        retentionDays: retentionDays(),
      }),
      ipAddress: ip,
    });
  }

  private async deleteEmbedding(input: FaceApplyInput) {
    const existing = await this.prisma.visitorFaceEmbedding.findUnique({
      where: { registrationId: input.registrationId },
      select: { id: true },
    });
    if (!existing) return;
    await this.prisma.visitorFaceEmbedding.delete({ where: { registrationId: input.registrationId } });
    await this.audit.record({
      actorUserId: input.actorUserId,
      action: 'face_embedding_delete',
      entityType: 'visitor_registration',
      entityId: input.registrationId,
      metadata: faceAuditMetadata({
        registrationNo: input.registrationNo,
        model: FACE_MODEL_ID,
        purpose: FACE_PURPOSE,
        deleted: true,
      }),
      ipAddress: input.ip,
    });
  }

  private async purgeExpired() {
    await this.prisma.visitorFaceEmbedding.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  }

  private async readStored(fileName: string | null): Promise<PhotoBytes | null> {
    if (!fileName) return null;
    const ext = fileName.endsWith('.png') ? 'png' : 'jpg';
    try {
      const bytes = await readFile(photoPath(fileName));
      return { bytes, ext };
    } catch {
      return null;
    }
  }
}
