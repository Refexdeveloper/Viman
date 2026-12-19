import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream, existsSync } from 'fs';
import { mkdir, readdir, stat, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import { randomUUID } from 'crypto';

/** Unfyd document names must match Document Configuration exactly. */
export const OCR_DOCUMENT_TYPES = ['DRIVING LICENCE', 'PAN', 'VOTER ID'] as const;
export type OcrDocumentType = (typeof OCR_DOCUMENT_TYPES)[number];

const TEMP_TTL_MS = 15 * 60 * 1000;
const MAX_BYTES = 8_000_000;
/** Unfyd substitutes this token. Send it unchanged. */
const UNFYD_INTERACTION_ID = '${{custom}}InteractionID$';

type TempFile = { path: string; type: string; expires: number };

/**
 * Calls Unfyd ExtractData for visitor ID proofs.
 * Unfyd fetches the image from UNFYD_PUBLIC_BASE_URL.
 * That value is the public https API origin, or that origin plus /backend when the website is the only public host.
 * Restart the API after that origin changes.
 * A laptop can use ngrok or Cloudflare to that origin. The temp file stays for 15 minutes.
 */
@Injectable()
export class OcrService {
  private readonly log = new Logger('Ocr');
  private readonly temps = new Map<string, TempFile>();

  constructor(private readonly config: ConfigService) {}

  async extract(documentType: string, imageDataUrl: string) {
    const type = normalizeDocType(documentType);
    if (!type) throw new BadRequestException('Choose PAN, Voter ID, or Driving Licence.');
    const file = decodeIdImage(imageDataUrl);
    const { baseUrl, botId } = this.readConfig();
    const publicBase = (this.config.get<string>('UNFYD_PUBLIC_BASE_URL') ?? '').trim().replace(/\/+$/, '');
    if (!isPublicApiOrigin(publicBase)) {
      throw new ServiceUnavailableException(
        'OCR is not configured. Set UNFYD_PUBLIC_BASE_URL to the public https API origin, or that origin plus /backend.',
      );
    }

    await this.prune();
    const id = randomUUID();
    const dir = join(process.cwd(), 'uploads', 'ocr-temp');
    await mkdir(dir, { recursive: true });
    const fileName = `${id}.${file.ext}`;
    const path = join(dir, fileName);
    await writeFile(path, file.bytes);
    this.temps.set(id, { path, type: file.mime, expires: Date.now() + TEMP_TTL_MS });

    const documentUrl = `${publicBase}/visitor-registrations/ocr-temp/${id}.${file.ext}`;
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api/admin/ExtractData`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          BotId: botId,
          InteractionId: UNFYD_INTERACTION_ID,
          DocumentType: type,
          Documents: [documentUrl],
        }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      await this.forget(id);
      this.log.warn('Unfyd ExtractData could not be reached.');
      throw new ServiceUnavailableException('OCR could not be reached. Try again.');
    }

    const text = await response.text();
    // Unfyd has already downloaded the file. Remove it so the public URL dies immediately.
    await this.forget(id);
    let body: unknown = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = {};
    }
    if (!response.ok) {
      const detail = unfydError(text);
      this.log.warn(`Unfyd ExtractData HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
      if (response.status === 401 || response.status === 403) {
        throw new ServiceUnavailableException('OCR refused the request. Check BotId and access.');
      }
      throw new ServiceUnavailableException('OCR failed. Check the image and document type.');
    }

    const fields = collectFields(body);
    const mapped = mapFields(type, fields);
    if (!mapped.idProofNumber && !mapped.name) {
      const note = readExtractError(body);
      if (/no document content/i.test(note)) {
        throw new BadRequestException('The image could not be read. Photograph the ID again, closer and in better light.');
      }
      const keys = Object.keys(fields).slice(0, 20);
      this.log.warn(`Unfyd ExtractData returned no mappable proof fields (${keys.join(', ') || 'none'}).`);
      const message = firstMessage(body);
      const keyNote = keys.length ? ` Unfyd keys: ${keys.join(', ')}.` : '';
      throw new BadRequestException(
        (message || 'No ID fields were extracted. Try a clearer photo or another document type.') + keyNote,
      );
    }
    return {
      documentType: type,
      idProofType: mapped.idProofType,
      idProofNumber: mapped.idProofNumber,
      name: mapped.name,
      interactionId: UNFYD_INTERACTION_ID,
      confidence: readConfidence(body),
    };
  }

  async tempFile(id: string) {
    await this.prune();
    const bare = id.replace(/\.(jpe?g|png|pdf)$/i, '');
    if (!/^[0-9a-f-]{36}$/i.test(bare)) throw new NotFoundException('File was not found.');
    const row = this.temps.get(bare);
    if (row && row.expires >= Date.now() && existsSync(row.path)) {
      this.log.log('OCR temp file was downloaded.');
      return { stream: createReadStream(row.path), type: row.type };
    }
    if (row) this.temps.delete(bare);
    const fromDisk = await this.readYoungTemp(bare);
    if (!fromDisk) throw new NotFoundException('File was not found.');
    this.log.log('OCR temp file was downloaded.');
    return fromDisk;
  }

  /** Serves a temp file after the in-memory row is gone, while the file is still under 15 minutes old. */
  private async readYoungTemp(id: string) {
    const dir = join(process.cwd(), 'uploads', 'ocr-temp');
    const files = [
      { ext: 'jpg', type: 'image/jpeg' },
      { ext: 'png', type: 'image/png' },
      { ext: 'pdf', type: 'application/pdf' },
    ];
    for (const file of files) {
      const path = join(dir, `${id}.${file.ext}`);
      if (!existsSync(path)) continue;
      try {
        const info = await stat(path);
        if (Date.now() - info.mtimeMs > TEMP_TTL_MS) return null;
      } catch {
        return null;
      }
      return { stream: createReadStream(path), type: file.type };
    }
    return null;
  }

  private readConfig() {
    const baseUrl = (this.config.get<string>('UNFYD_OCR_BASE_URL') ?? 'https://refex-live.unfyd.com/unfyd-prism')
      .trim()
      .replace(/\/+$/, '');
    const botId = (this.config.get<string>('UNFYD_OCR_BOT_ID') ?? '').trim();
    if (!/^https:\/\//i.test(baseUrl) || !botId) {
      throw new ServiceUnavailableException('OCR is not configured. Set UNFYD_OCR_BOT_ID in .env.');
    }
    return { baseUrl, botId };
  }

  private async forget(id: string) {
    const row = this.temps.get(id);
    this.temps.delete(id);
    if (row) {
      try {
        await unlink(row.path);
      } catch {
        /* already gone */
      }
    }
  }

  private async prune() {
    const now = Date.now();
    for (const [id, row] of this.temps) {
      if (row.expires < now) {
        this.temps.delete(id);
        unlink(row.path).catch(() => undefined);
      }
    }
    const dir = join(process.cwd(), 'uploads', 'ocr-temp');
    let names: string[] = [];
    try {
      names = await readdir(dir);
    } catch {
      return;
    }
    await Promise.all(
      names.map(async (name) => {
        const path = join(dir, name);
        try {
          const info = await stat(path);
          if (now - info.mtimeMs > TEMP_TTL_MS) await unlink(path);
        } catch {
          /* already gone */
        }
      }),
    );
  }
}

/** Public https API origin, or that origin plus /backend for a site that proxies the API. */
export function isPublicApiOrigin(value: string) {
  try {
    const url = new URL(value);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      (path === '/' || path === '/backend') &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
}

function normalizeDocType(value: string): OcrDocumentType | '' {
  const raw = value.trim().toUpperCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (raw === 'DRIVING LICENCE' || raw === 'DRIVING LICENSE') return 'DRIVING LICENCE';
  if (raw === 'PAN' || raw === 'PAN CARD') return 'PAN';
  if (raw === 'VOTER ID' || raw === 'VOTERID' || raw === 'EPIC' || raw === 'ELECTION VOTER ID') return 'VOTER ID';
  return '';
}

function decodeIdImage(value: string): { bytes: Buffer; ext: string; mime: string } {
  const match = value.trim().match(/^data:(image\/jpeg|image\/png|application\/pdf);base64,([A-Za-z0-9+/=\r\n]+)$/i);
  if (!match) throw new BadRequestException('Upload a JPG, PNG, or PDF of the ID.');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length < 32 || bytes.length > MAX_BYTES) {
    throw new BadRequestException('The ID file is empty or too large (max 8 MB).');
  }
  const mime = match[1].toLowerCase();
  if (mime === 'image/jpeg') return { bytes, ext: 'jpg', mime };
  if (mime === 'image/png') return { bytes, ext: 'png', mime };
  return { bytes, ext: 'pdf', mime: 'application/pdf' };
}

const SKIP_FIELD_KEYS = new Set([
  'BotId',
  'InteractionId',
  'request_id',
  'AttachmentID',
  'Page ID',
  'Page Number',
  'Document Name',
  'status',
  'success',
  'confidence',
  'message',
  'DOCUMENT_NAME',
  'ERROR_MESSAGE',
  'ProcessedAttachments',
]);

/** Pair objects use these as the field name, never as the extracted value. */
const PAIR_NAME_KEYS = ['Field Name', 'FieldName', 'Field', 'field', 'fieldName', 'field_name', 'Key', 'key', 'Label'];
const PAIR_VALUE_KEYS = ['Value', 'value', 'Text', 'text', 'Extracted Value', 'extractedValue', 'ExtractedValue'];

/**
 * Aliases match docs/unfyd-ocr-setup.md. First hit wins.
 * Matching ignores case and treats spaces, hyphens, and underscores as the same.
 */
export const OCR_NUMBER_ALIASES: Record<OcrDocumentType, readonly string[]> = {
  'DRIVING LICENCE': [
    'DLNO',
    'DL_No',
    'DL_Number',
    'DLNumber',
    'Licence_Number',
    'License_Number',
    'Driving_Licence_Number',
    'Driving_License_Number',
  ],
  PAN: ['PAN_NO', 'PAN_Number', 'PAN', 'PANNumber', 'Permanent_Account_Number'],
  'VOTER ID': ['EPIC_NO', 'EPIC', 'Voter_ID_Number', 'VoterID', 'EPIC_Number', 'Election_ID', 'Voter_Card_Number'],
};

export const OCR_NAME_ALIASES: Record<OcrDocumentType, readonly string[]> = {
  'DRIVING LICENCE': ['Name', 'Full_Name', 'FullName', 'Holder_Name', 'Applicant_Name', 'Card_Holder_Name'],
  PAN: ['Name', 'Full_Name', 'FullName', 'PAN_Name', 'Holder_Name', 'Card_Holder_Name'],
  'VOTER ID': ['Name', 'Full_Name', 'FullName', 'Elector_Name', 'Holder_Name', 'Card_Holder_Name'],
};

/** Walk ExtractData JSON. Keeps field keys only; callers must not log the values. */
export function collectFields(body: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (key: string, value: string) => {
    const name = key.trim();
    const text = value.trim();
    if (!name || !text || SKIP_FIELD_KEYS.has(name)) return;
    out[name] = text;
  };
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const row = node as Record<string, unknown>;
    const paired = pairField(row);
    if (paired) put(paired.key, paired.value);
    for (const [key, value] of Object.entries(row)) {
      if (typeof value === 'string' || typeof value === 'number') {
        put(key, String(value));
      } else if (value && typeof value === 'object') {
        const leaf = leafValue(value);
        if (leaf) put(key, leaf);
        visit(value);
      }
    }
  };
  visit(body);
  return out;
}

export function mapFields(type: OcrDocumentType, fields: Record<string, string>) {
  return {
    idProofType:
      type === 'DRIVING LICENCE' ? ('DRIVING_LICENCE' as const) : type === 'PAN' ? ('PAN_CARD' as const) : ('VOTER_ID' as const),
    idProofNumber: pickField(fields, OCR_NUMBER_ALIASES[type]),
    name: pickField(fields, OCR_NAME_ALIASES[type]),
  };
}

function pickField(fields: Record<string, string>, keys: readonly string[]) {
  const entries = Object.entries(fields);
  for (const key of keys) {
    const exact = entries.find(([name, value]) => value && name === key);
    if (exact) return exact[1];
    const target = normKey(key);
    const found = entries.find(([name, value]) => value && normKey(name) === target);
    if (found) return found[1];
  }
  return '';
}

function normKey(value: string) {
  return value.toLowerCase().replace(/[\s_-]+/g, '');
}

function pairField(row: Record<string, unknown>): { key: string; value: string } | null {
  let name = '';
  let val = '';
  for (const key of PAIR_NAME_KEYS) {
    const value = row[key];
    if (typeof value === 'string' && value.trim()) {
      name = value.trim();
      break;
    }
  }
  for (const key of PAIR_VALUE_KEYS) {
    const value = row[key];
    if ((typeof value === 'string' || typeof value === 'number') && String(value).trim()) {
      val = String(value).trim();
      break;
    }
  }
  if (!name || !val) return null;
  return { key: name, value: val };
}

function leafValue(node: unknown): string {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return '';
  const row = node as Record<string, unknown>;
  for (const key of PAIR_VALUE_KEYS) {
    const value = row[key];
    if ((typeof value === 'string' || typeof value === 'number') && String(value).trim()) {
      return String(value).trim();
    }
  }
  return '';
}

function unfydError(text: string) {
  try {
    const parsed = JSON.parse(text) as { error?: unknown; details?: unknown };
    const error = typeof parsed.error === 'string' ? parsed.error : '';
    const details = typeof parsed.details === 'string' ? parsed.details : '';
    const clip = `${error} ${details}`.replace(/\s+/g, ' ').trim().slice(0, 180);
    if (!clip || /botid|pan_no|epic_no|dl_no/i.test(clip)) return '';
    return clip;
  } catch {
    return '';
  }
}

function readExtractError(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  if (Array.isArray(body)) return body.map(readExtractError).find(Boolean) ?? '';
  const row = body as Record<string, unknown>;
  if (typeof row.ERROR_MESSAGE === 'string') return row.ERROR_MESSAGE;
  for (const value of Object.values(row)) {
    if (value && typeof value === 'object') {
      const found = readExtractError(value);
      if (found) return found;
    }
  }
  return '';
}

function firstMessage(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const row = body as Record<string, unknown>;
  if (typeof row.message === 'string') return row.message;
  if (Array.isArray(row.message) && typeof row.message[0] === 'string') return row.message[0];
  if (row.error && typeof row.error === 'object') {
    const err = row.error as { message?: unknown };
    if (typeof err.message === 'string') return err.message;
  }
  return '';
}

function readConfidence(body: unknown): number | null {
  const walk = (node: unknown): number | null => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = walk(item);
        if (found !== null) return found;
      }
      return null;
    }
    const row = node as Record<string, unknown>;
    if (typeof row.confidence === 'number') return row.confidence;
    for (const value of Object.values(row)) {
      const found = walk(value);
      if (found !== null) return found;
    }
    return null;
  };
  return walk(body);
}
