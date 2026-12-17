/** Returning-visitor face match. See docs/face-recognition.md. */

export const FACE_MODEL_ID = 'viman-appearance-128-v1';
export const FACE_DIMENSIONS = 128;
/** Purpose stored with the embedding. Not a watchlist and not an Aadhaar lookup. */
export const FACE_PURPOSE = 'returning_visitor_recognition';
/** Latest consented embeddings compared at one location. Not an external gallery. */
export const FACE_SCAN_LIMIT = 500;

/** Cosine similarity on unit vectors. At or above this, staff may confirm the person. */
export const STRONG_COSINE = 0.92;
/** At or above this, but below strong: show a hint only. Cannot confirm and cannot check in. */
export const WEAK_COSINE = 0.8;

const DEFAULT_RETENTION_DAYS = 90;

export type FaceBand = 'none' | 'weak' | 'strong';

export type FaceGalleryHit = {
  visitorId: string;
  registrationId: string;
  registrationNo: string;
  name: string;
  mobile: string;
  email: string;
  personalEmail: string;
  company: string;
  score: number;
};

export type WeakFaceSuggestion = {
  band: 'weak';
  score: number;
  canConfirm: false;
  autoCheckIn: false;
  registrationNo: string;
  name: string;
};

export type StrongFaceSuggestion = {
  band: 'strong';
  score: number;
  canConfirm: true;
  autoCheckIn: false;
  registrationNo: string;
  name: string;
  visitorId: string;
  registrationId: string;
  mobile: string;
  email: string;
  personalEmail: string;
  company: string;
  photoRegistrationId: string;
};

export type FaceSuggestion = WeakFaceSuggestion | StrongFaceSuggestion;

export type FacePlan = { action: 'store' } | { action: 'delete' } | { action: 'skip' };

/** Face similarity is never a check-in. Weak and strong are the same on this point. */
export function faceMatchCheckInAllowed(_band: FaceBand): false {
  return false;
}

export function retentionDays(raw = process.env.FACE_RETENTION_DAYS) {
  const parsed = Number(raw ?? DEFAULT_RETENTION_DAYS);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) return DEFAULT_RETENTION_DAYS;
  return parsed;
}

export function cosine(left: number[], right: number[]) {
  if (left.length === 0 || left.length !== right.length) return 0;
  let dot = 0;
  for (let index = 0; index < left.length; index += 1) dot += left[index] * right[index];
  if (!Number.isFinite(dot)) return 0;
  return Math.min(1, Math.max(-1, dot));
}

export function decide(score: number): { band: FaceBand; canConfirm: boolean } {
  if (!Number.isFinite(score) || score < WEAK_COSINE) return { band: 'none', canConfirm: false };
  if (score < STRONG_COSINE) return { band: 'weak', canConfirm: false };
  return { band: 'strong', canConfirm: true };
}

/**
 * A new photograph is embedded only with consent. Without consent the previous
 * embedding for that registration is removed, because it no longer matches this photo.
 * Omitting consent on an update that keeps the old photo leaves the stored embedding.
 */
export function planFaceWrite(input: {
  hasNewPhoto: boolean;
  hasStoredPhoto: boolean;
  consent: boolean | undefined;
}): FacePlan {
  if (input.hasNewPhoto) return input.consent === true ? { action: 'store' } : { action: 'delete' };
  if (input.consent === true && input.hasStoredPhoto) return { action: 'store' };
  if (input.consent === false) return { action: 'delete' };
  return { action: 'skip' };
}

/** Same location, and still inside the retention window. */
export function isInLocationWindow(
  row: { locationId: string; createdAt: Date; expiresAt: Date },
  locationId: string,
  now: Date,
) {
  return (
    row.locationId === locationId &&
    row.createdAt.getTime() <= now.getTime() &&
    row.expiresAt.getTime() > now.getTime()
  );
}

export function bestPerVisitor(hits: FaceGalleryHit[], limit = 3) {
  const byVisitor = new Map<string, FaceGalleryHit>();
  for (const hit of hits) {
    if (decide(hit.score).band === 'none') continue;
    const current = byVisitor.get(hit.visitorId);
    if (!current || hit.score > current.score) byVisitor.set(hit.visitorId, hit);
  }
  return [...byVisitor.values()].sort((left, right) => right.score - left.score).slice(0, limit);
}

/** Strong matches can fill the desk form. Weak matches name the person only. Neither checks anyone in. */
export function toPublicSuggestion(hit: FaceGalleryHit): FaceSuggestion | null {
  const decision = decide(hit.score);
  if (decision.band === 'none' || faceMatchCheckInAllowed(decision.band)) return null;
  const score = Number(hit.score.toFixed(3));
  if (decision.band === 'weak') {
    return {
      band: 'weak',
      score,
      canConfirm: false,
      autoCheckIn: false,
      registrationNo: hit.registrationNo,
      name: hit.name,
    };
  }
  return {
    band: 'strong',
    score,
    canConfirm: true,
    autoCheckIn: false,
    registrationNo: hit.registrationNo,
    name: hit.name,
    visitorId: hit.visitorId,
    registrationId: hit.registrationId,
    mobile: hit.mobile,
    email: hit.email,
    personalEmail: hit.personalEmail,
    company: hit.company,
    photoRegistrationId: hit.registrationId,
  };
}

const AUDIT_KEYS = new Set([
  'registrationNo',
  'model',
  'purpose',
  'stored',
  'deleted',
  'locationId',
  'strong',
  'weak',
  'retentionDays',
]);

/** Audit rows list what happened. They never keep the embedding, the photograph, or an ID number. */
export function faceAuditMetadata(input: Record<string, unknown>) {
  const metadata: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!AUDIT_KEYS.has(key)) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') metadata[key] = value;
  }
  return metadata;
}
