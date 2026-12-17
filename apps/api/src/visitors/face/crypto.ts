import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { FACE_DIMENSIONS } from './policy';

const PREFIX = 'face:v1:';

/**
 * AES-256-GCM for the face embedding at rest.
 * FACE_EMBEDDING_KEY is preferred. ID_PROOF_ENCRYPTION_KEY is the fallback so an
 * existing deployment can store embeddings without a second secret.
 * There is no plaintext fallback: without a key the embedding is not written.
 */
export function faceKeyConfigured() {
  return readKey() !== null;
}

export function encryptEmbedding(vector: number[]) {
  if (vector.length !== FACE_DIMENSIONS) throw new Error('BAD_EMBEDDING');
  const key = readKey();
  if (!key) throw new Error('NO_FACE_KEY');
  const plain = Buffer.alloc(vector.length * 4);
  for (let index = 0; index < vector.length; index += 1) plain.writeFloatLE(vector[index], index * 4);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptEmbedding(stored: string) {
  if (!stored?.startsWith(PREFIX)) return null;
  const key = readKey();
  if (!key) return null;
  const [ivB64, tagB64, dataB64] = stored.slice(PREFIX.length).split('.');
  if (!ivB64 || !tagB64 || !dataB64) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const plain = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]);
    if (plain.length !== FACE_DIMENSIONS * 4) return null;
    const vector = new Array<number>(FACE_DIMENSIONS);
    for (let index = 0; index < FACE_DIMENSIONS; index += 1) vector[index] = plain.readFloatLE(index * 4);
    return vector;
  } catch {
    return null;
  }
}

function readKey(): Buffer | null {
  const raw = (process.env.FACE_EMBEDDING_KEY || process.env.ID_PROOF_ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  return createHash('sha256').update(`viman-face:${raw}`).digest();
}
