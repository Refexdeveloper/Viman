import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';

const MAX_BYTES = 400_000;

export function decodeSignature(value: string): { bytes: Buffer } {
  const match = value.trim().match(/^data:image\/png;base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!match) throw new Error('BAD_SIGNATURE');
  const bytes = Buffer.from(match[1], 'base64');
  if (bytes.length < 32 || bytes.length > MAX_BYTES) throw new Error('BAD_SIGNATURE');
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50) throw new Error('BAD_SIGNATURE');
  return { bytes };
}

export function signaturePath(fileName: string) {
  return join(process.cwd(), 'uploads', 'signatures', fileName);
}

export async function saveSignature(id: string, signature: { bytes: Buffer }) {
  const fileName = `${id}.png`;
  const directory = join(process.cwd(), 'uploads', 'signatures');
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, fileName), signature.bytes);
  return fileName;
}
