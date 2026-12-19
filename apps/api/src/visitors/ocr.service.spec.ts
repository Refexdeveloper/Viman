import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { mkdir, readdir, rm, utimes, writeFile } from 'fs/promises';
import { join } from 'path';
import { describe, it } from 'node:test';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { encode } from 'jpeg-js';
import { isPublicApiOrigin, OcrService } from './ocr.service';

const dir = join(process.cwd(), 'uploads', 'ocr-temp');

function service(values: Record<string, string>) {
  return new OcrService({ get: (key: string) => values[key] } as ConfigService);
}

function jpegDataUrl() {
  const jpeg = encode({ data: Buffer.from([255, 0, 0, 255]), width: 1, height: 1 }, 50);
  return `data:image/jpeg;base64,${Buffer.from(jpeg.data).toString('base64')}`;
}

async function names() {
  try {
    return await readdir(dir);
  } catch {
    return [];
  }
}

describe('OCR configuration', () => {
  const types = ['DRIVING LICENCE', 'PAN', 'VOTER ID'] as const;

  for (const documentType of types) {
    it(`accepts a JPG for ${documentType} and saves nothing when OCR is not configured`, async () => {
      const before = new Set(await names());
      const ocr = service({});
      await assert.rejects(
        () => ocr.extract(documentType, jpegDataUrl()),
        (error: unknown) => {
          assert.ok(error instanceof ServiceUnavailableException);
          assert.match(error.message, /UNFYD_OCR_BOT_ID/);
          return true;
        },
      );
      const after = await names();
      assert.deepEqual(
        after.filter((name) => !before.has(name)),
        [],
      );
    });
  }

  it('names the public API origin when that setting is missing', async () => {
    const before = new Set(await names());
    const ocr = service({ UNFYD_OCR_BOT_ID: 'present', UNFYD_OCR_BASE_URL: 'https://refex-live.unfyd.com/unfyd-prism' });
    await assert.rejects(
      () => ocr.extract('PAN Card', jpegDataUrl()),
      (error: unknown) => {
        assert.ok(error instanceof ServiceUnavailableException);
        assert.match(error.message, /UNFYD_PUBLIC_BASE_URL/);
        return true;
      },
    );
    const after = await names();
    assert.deepEqual(
      after.filter((name) => !before.has(name)),
      [],
    );
  });

  it('accepts a public https API origin, or that origin plus /backend', () => {
    assert.equal(isPublicApiOrigin('https://api.example.com'), true);
    assert.equal(isPublicApiOrigin('https://viman.refexone.com/backend'), true);
    assert.equal(isPublicApiOrigin('https://viman.refexone.com'), true);
    assert.equal(isPublicApiOrigin('https://viman.refexone.com/backend/'), true);
    assert.equal(isPublicApiOrigin('http://10.0.0.8:4000'), false);
    assert.equal(isPublicApiOrigin('https://viman.refexone.com/api'), false);
  });
});

describe('OCR temp files', () => {
  it('serves a young file after the memory entry is gone', async () => {
    const id = randomUUID();
    const path = join(dir, `${id}.jpg`);
    await mkdir(dir, { recursive: true });
    await writeFile(path, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    try {
      const file = await service({}).tempFile(`${id}.jpg`);
      const chunks: Buffer[] = [];
      for await (const chunk of file.stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      assert.equal(file.type, 'image/jpeg');
      assert.ok(Buffer.concat(chunks).length > 0);
    } finally {
      await rm(path, { force: true });
    }
  });

  it('does not serve a file older than 15 minutes', async () => {
    const id = randomUUID();
    const path = join(dir, `${id}.png`);
    await mkdir(dir, { recursive: true });
    await writeFile(path, Buffer.from('png'));
    const old = new Date(Date.now() - 16 * 60 * 1000);
    await utimes(path, old, old);
    try {
      await assert.rejects(() => service({}).tempFile(id), NotFoundException);
    } finally {
      await rm(path, { force: true });
    }
  });
});
