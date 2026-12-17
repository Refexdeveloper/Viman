import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const PREFIX = 'enc:v1:';

/**
 * AES-256-GCM for visitor ID proof number and proof name at rest.
 * Set ID_PROOF_ENCRYPTION_KEY in .env (any long secret; we derive a 32-byte key).
 * Values without the enc:v1: prefix are treated as legacy plaintext (encrypt-on-next-write).
 */
export function encryptIdProof(plain: string): string {
  const text = plain.trim();
  if (!text) return '';
  if (text.startsWith(PREFIX)) return text;
  const key = readKey();
  if (!key) return text;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/** Returns plaintext. Legacy unencrypted values pass through. */
export function decryptIdProof(stored: string): string {
  const value = stored ?? '';
  if (!value) return '';
  if (!value.startsWith(PREFIX)) return value;
  const key = readKey();
  if (!key) return '';
  const body = value.slice(PREFIX.length);
  const [ivB64, tagB64, dataB64] = body.split('.');
  if (!ivB64 || !tagB64 || !dataB64) return '';
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function isEncryptedIdProof(value: string) {
  return (value ?? '').startsWith(PREFIX);
}

/** A new proof number replaces the stored one. Masked values (•) are left as-is. */
export function isReplacementIdProof(value: string) {
  const text = (value ?? '').trim();
  return text.length > 0 && !text.includes('•');
}

/**
 * Encrypt-on-write for idProofNumber and idProofName.
 * When ID_PROOF_ENCRYPTION_KEY is set, new values are AES-256-GCM. Empty submissions keep the stored value.
 */
export function sealIdProofFields(
  submittedNumber: string,
  submittedName: string,
  existingNumber = '',
  existingName = '',
) {
  const number = (submittedNumber ?? '').trim();
  const name = (submittedName ?? '').trim();
  return {
    idProofNumber: isReplacementIdProof(number) ? encryptIdProof(number) : existingNumber,
    idProofName: name ? encryptIdProof(name) : existingName,
  };
}

export function maskIdProof(plainOrStored: string) {
  const plain = decryptIdProof(plainOrStored);
  const clean = plain.replace(/\s/g, '');
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(clean.length - 4, 8))}${clean.slice(-4)}`;
}

function readKey(): Buffer | null {
  const raw = (process.env.ID_PROOF_ENCRYPTION_KEY ?? '').trim();
  if (!raw) return null;
  return createHash('sha256').update(raw).digest();
}
