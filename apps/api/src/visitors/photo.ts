import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';

const MAX_BYTES = 1_500_000;

export function decodePhoto(value: string): { bytes: Buffer; ext: 'jpg' | 'png' } {
  const match = value.match(/^data:(image\/jpeg|image\/png);base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!match) throw new Error('BAD_PHOTO');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length < 32 || bytes.length > MAX_BYTES) throw new Error('BAD_PHOTO');
  if (match[1] === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8) return { bytes, ext: 'jpg' };
  if (match[1] === 'image/png' && bytes[0] === 0x89 && bytes[1] === 0x50) return { bytes, ext: 'png' };
  throw new Error('BAD_PHOTO');
}

export function photoPath(fileName: string) {
  return join(process.cwd(), 'uploads', 'visitors', fileName);
}

export async function savePhoto(id: string, photo: { bytes: Buffer; ext: 'jpg' | 'png' }) {
  const fileName = `${id}.${photo.ext}`;
  const directory = join(process.cwd(), 'uploads', 'visitors');
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, fileName), photo.bytes);
  return fileName;
}
