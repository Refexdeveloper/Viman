import { decode as decodeJpeg } from 'jpeg-js';
import { PNG } from 'pngjs';
import { FACE_DIMENSIONS, FACE_MODEL_ID } from './policy';

const EDGE = 64;
const BLOCKS = 8;
const CELL = EDGE / BLOCKS;

/**
 * Model `viman-appearance-128-v1`.
 * Decode the visitor photograph, resample to 64×64 grayscale, then a 128-d unit vector:
 * 8×8 block mean luminance (center-weighted) and 8×8 block gradient energy.
 * This is a local appearance descriptor, not a neural face recognizer.
 * Limits are in docs/face-recognition.md.
 */
export function embedPhoto(photo: { bytes: Buffer; ext: 'jpg' | 'png' }) {
  const image = photo.ext === 'png' ? readPng(photo.bytes) : readJpeg(photo.bytes);
  const vector = embedRgba(image.data, image.width, image.height);
  if (vector.length !== FACE_DIMENSIONS) throw new Error('BAD_EMBEDDING');
  return vector;
}

export function embedModelId() {
  return FACE_MODEL_ID;
}

export function embedRgba(data: Uint8Array | Buffer, width: number, height: number) {
  if (width < 8 || height < 8) throw new Error('BAD_PHOTO');
  if (data.length < width * height * 4) throw new Error('BAD_PHOTO');
  const gray = new Float64Array(EDGE * EDGE);
  for (let y = 0; y < EDGE; y += 1) {
    const srcY = Math.min(height - 1, Math.floor(((y + 0.5) * height) / EDGE));
    for (let x = 0; x < EDGE; x += 1) {
      const srcX = Math.min(width - 1, Math.floor(((x + 0.5) * width) / EDGE));
      const index = (srcY * width + srcX) * 4;
      gray[y * EDGE + x] = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
    }
  }
  let sum = 0;
  for (const value of gray) sum += value;
  const mean = sum / gray.length;
  let variance = 0;
  for (const value of gray) {
    const delta = value - mean;
    variance += delta * delta;
  }
  if (variance / gray.length < 4) throw new Error('FLAT_PHOTO');

  const vector = new Array<number>(FACE_DIMENSIONS);
  let cursor = 0;
  for (let blockY = 0; blockY < BLOCKS; blockY += 1) {
    for (let blockX = 0; blockX < BLOCKS; blockX += 1) {
      let luminance = 0;
      let gradient = 0;
      let count = 0;
      for (let y = blockY * CELL; y < (blockY + 1) * CELL; y += 1) {
        for (let x = blockX * CELL; x < (blockX + 1) * CELL; x += 1) {
          const value = gray[y * EDGE + x];
          luminance += value * centerWeight(x, y);
          const left = gray[y * EDGE + Math.max(0, x - 1)];
          gradient += Math.abs(value - left);
          count += 1;
        }
      }
      vector[cursor] = luminance / count / 255;
      vector[cursor + 1] = gradient / count / 255;
      cursor += 2;
    }
  }
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm);
  if (!Number.isFinite(norm) || norm < 1e-8) throw new Error('FLAT_PHOTO');
  return vector.map((value) => value / norm);
}

function centerWeight(x: number, y: number) {
  const dx = (x + 0.5) / EDGE - 0.5;
  const dy = (y + 0.5) / EDGE - 0.5;
  return Math.exp(-(dx * dx + dy * dy) / 0.18);
}

function readJpeg(bytes: Buffer) {
  try {
    const decoded = decodeJpeg(bytes, { useTArray: true, formatAsRGBA: true });
    if (!decoded.width || !decoded.height) throw new Error('BAD_PHOTO');
    return { data: decoded.data, width: decoded.width, height: decoded.height };
  } catch (error) {
    if (error instanceof Error && error.message === 'BAD_PHOTO') throw error;
    throw new Error('BAD_PHOTO');
  }
}

function readPng(bytes: Buffer) {
  try {
    const decoded = PNG.sync.read(bytes);
    if (!decoded.width || !decoded.height) throw new Error('BAD_PHOTO');
    return { data: decoded.data, width: decoded.width, height: decoded.height };
  } catch (error) {
    if (error instanceof Error && error.message === 'BAD_PHOTO') throw error;
    throw new Error('BAD_PHOTO');
  }
}
