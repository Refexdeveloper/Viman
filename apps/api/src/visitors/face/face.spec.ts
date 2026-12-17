import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encode } from 'jpeg-js';
import { PNG } from 'pngjs';
import { decryptEmbedding, encryptEmbedding } from './crypto';
import { embedPhoto, embedRgba } from './embed';
import {
  FACE_PURPOSE,
  type FaceGalleryHit,
  bestPerVisitor,
  cosine,
  decide,
  faceAuditMetadata,
  faceMatchCheckInAllowed,
  isInLocationWindow,
  planFaceWrite,
  retentionDays,
  toPublicSuggestion,
} from './policy';

const hit = (score: number, visitorId = 'visitor-1'): FaceGalleryHit => ({
  visitorId,
  registrationId: `reg-${visitorId}`,
  registrationNo: 'VIS-000125',
  name: 'Ada Visitor',
  mobile: '9876543210',
  email: 'ada@example.com',
  personalEmail: '',
  company: 'Example',
  score,
});

describe('face match policy', () => {
  it('never allows check-in from a face score', () => {
    for (const score of [0, 0.5, 0.85, 0.92, 0.99, 1]) {
      const decision = decide(score);
      assert.equal(faceMatchCheckInAllowed(decision.band), false);
      const suggestion = toPublicSuggestion(hit(score));
      if (suggestion) assert.equal(suggestion.autoCheckIn, false);
    }
  });

  it('treats a strong score as staff-confirmable and a weak score as a hint', () => {
    const strong = toPublicSuggestion(hit(0.97));
    assert.ok(strong);
    assert.equal(strong.band, 'strong');
    assert.equal(strong.canConfirm, true);
    assert.equal(strong.autoCheckIn, false);
    assert.equal('mobile' in strong, true);

    const weak = toPublicSuggestion(hit(0.85));
    assert.ok(weak);
    assert.equal(weak.band, 'weak');
    assert.equal(weak.canConfirm, false);
    assert.equal(weak.autoCheckIn, false);
    assert.deepEqual(Object.keys(weak).sort(), ['autoCheckIn', 'band', 'canConfirm', 'name', 'registrationNo', 'score']);
    assert.equal('mobile' in weak, false);
    assert.equal('aadhaar' in weak, false);
    assert.equal('embedding' in weak, false);
    assert.equal(toPublicSuggestion(hit(0.5)), null);
  });

  it('keeps matches inside one location and the retention window', () => {
    const now = new Date('2026-12-14T12:00:00.000Z');
    const open = {
      locationId: 'towers',
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      expiresAt: new Date('2027-03-01T00:00:00.000Z'),
    };
    assert.equal(isInLocationWindow(open, 'towers', now), true);
    assert.equal(isInLocationWindow(open, 'bazullah', now), false);
    assert.equal(
      isInLocationWindow({ ...open, expiresAt: new Date('2026-12-01T00:00:00.000Z') }, 'towers', now),
      false,
    );
    assert.equal(
      isInLocationWindow({ ...open, createdAt: new Date('2026-12-15T00:00:00.000Z') }, 'towers', now),
      false,
    );
  });

  it('stores an embedding only with consent', () => {
    assert.deepEqual(planFaceWrite({ hasNewPhoto: true, hasStoredPhoto: false, consent: true }), { action: 'store' });
    assert.deepEqual(planFaceWrite({ hasNewPhoto: true, hasStoredPhoto: true, consent: false }), { action: 'delete' });
    assert.deepEqual(planFaceWrite({ hasNewPhoto: true, hasStoredPhoto: false, consent: undefined }), {
      action: 'delete',
    });
    assert.deepEqual(planFaceWrite({ hasNewPhoto: false, hasStoredPhoto: true, consent: undefined }), {
      action: 'skip',
    });
    assert.deepEqual(planFaceWrite({ hasNewPhoto: false, hasStoredPhoto: true, consent: false }), { action: 'delete' });
  });

  it('drops embeddings, photographs, and ID numbers from the audit row', () => {
    const metadata = faceAuditMetadata({
      registrationNo: 'VIS-000125',
      model: 'viman-appearance-128-v1',
      purpose: FACE_PURPOSE,
      stored: true,
      embedding: [0.125, 0.5],
      photo: 'data:image/jpeg;base64,AAAA',
      cipher: 'face:v1:secret',
      aadhaar: '123412341234',
      idProofNumber: 'ABCDE1234F',
      vector: [1, 2, 3],
    });
    assert.deepEqual(metadata, {
      registrationNo: 'VIS-000125',
      model: 'viman-appearance-128-v1',
      purpose: FACE_PURPOSE,
      stored: true,
    });
    assert.equal(JSON.stringify(metadata).includes('0.125'), false);
    assert.equal(JSON.stringify(metadata).includes('aadhaar'), false);
    assert.equal(JSON.stringify(metadata).includes('ABCDE'), false);
  });

  it('returns one suggestion per visitor, strongest first', () => {
    const ranked = bestPerVisitor([
      hit(0.85, 'a'),
      hit(0.99, 'b'),
      hit(0.93, 'a'),
      hit(0.2, 'c'),
    ]);
    assert.deepEqual(
      ranked.map((item) => item.visitorId),
      ['b', 'a'],
    );
    assert.equal(ranked[1].score, 0.93);
  });

  it('uses a 90 day retention window unless a value from 1 to 365 is set', () => {
    assert.equal(retentionDays(undefined), 90);
    assert.equal(retentionDays('30'), 30);
    assert.equal(retentionDays('0'), 90);
    assert.equal(retentionDays('400'), 90);
  });
});

describe('appearance embedding', () => {
  it('matches the same photograph and does not strong-match a different one', () => {
    const face = jpeg(paintFace);
    const again = jpeg(paintFace);
    const stripes = jpeg(paintStripes);
    const same = cosine(embedPhoto({ bytes: face, ext: 'jpg' }), embedPhoto({ bytes: again, ext: 'jpg' }));
    const different = cosine(embedPhoto({ bytes: face, ext: 'jpg' }), embedPhoto({ bytes: stripes, ext: 'jpg' }));
    assert.ok(same >= 0.99, `same photo cosine ${same}`);
    assert.equal(decide(same).band, 'strong');
    assert.ok(different < 0.92, `different photo cosine ${different}`);
    assert.equal(decide(different).canConfirm, false);
    assert.equal(faceMatchCheckInAllowed(decide(different).band), false);
  });

  it('reads a PNG and rejects a blank frame', () => {
    const png = new PNG({ width: 32, height: 32 });
    for (let y = 0; y < 32; y += 1) {
      for (let x = 0; x < 32; x += 1) {
        const index = (y * 32 + x) * 4;
        const [red, green, blue] = paintFace(x, y, 32, 32);
        png.data[index] = red;
        png.data[index + 1] = green;
        png.data[index + 2] = blue;
        png.data[index + 3] = 255;
      }
    }
    const fromFile = embedPhoto({ bytes: PNG.sync.write(png), ext: 'png' });
    const direct = embedRgba(png.data, 32, 32);
    assert.ok(cosine(fromFile, direct) > 0.999);
    const flat = Buffer.alloc(32 * 32 * 4, 40);
    assert.throws(() => embedRgba(flat, 32, 32), /FLAT_PHOTO/);
  });

  it('stores the embedding as ciphertext, not the vector text', () => {
    const previousFace = process.env.FACE_EMBEDDING_KEY;
    const previousProof = process.env.ID_PROOF_ENCRYPTION_KEY;
    process.env.FACE_EMBEDDING_KEY = 'test-face-key';
    delete process.env.ID_PROOF_ENCRYPTION_KEY;
    try {
      const vector = embedPhoto({ bytes: jpeg(paintFace), ext: 'jpg' });
      const cipher = encryptEmbedding(vector);
      assert.equal(cipher.startsWith('face:v1:'), true);
      assert.equal(cipher.includes('0.'), false);
      const roundTrip = decryptEmbedding(cipher);
      assert.ok(roundTrip);
      assert.ok(cosine(vector, roundTrip) > 0.999);
      assert.equal(decryptEmbedding('enc:v1:not-a-face'), null);
    } finally {
      if (previousFace === undefined) delete process.env.FACE_EMBEDDING_KEY;
      else process.env.FACE_EMBEDDING_KEY = previousFace;
      if (previousProof === undefined) delete process.env.ID_PROOF_ENCRYPTION_KEY;
      else process.env.ID_PROOF_ENCRYPTION_KEY = previousProof;
    }
  });
});

function jpeg(paint: (x: number, y: number, width: number, height: number) => [number, number, number]) {
  const width = 48;
  const height = 48;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [red, green, blue] = paint(x, y, width, height);
      const index = (y * width + x) * 4;
      data[index] = red;
      data[index + 1] = green;
      data[index + 2] = blue;
      data[index + 3] = 255;
    }
  }
  return encode({ data, width, height }, 90).data;
}

function paintFace(x: number, y: number, width: number, height: number): [number, number, number] {
  const dx = (x + 0.5) / width - 0.5;
  const dy = (y + 0.5) / height - 0.42;
  const inFace = dx * dx + dy * dy < 0.08;
  if (inFace) return [180, 140, 120];
  return [20, 40, 70];
}

function paintStripes(x: number): [number, number, number] {
  const on = Math.floor(x / 4) % 2 === 0;
  return on ? [250, 250, 250] : [5, 5, 5];
}
