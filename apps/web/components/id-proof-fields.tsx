'use client';

import { useRef, useState } from 'react';
import { ApiError, api } from '../lib/api';

const OPTIONS = [
  { value: 'DRIVING_LICENCE', label: 'Driving Licence', ocr: 'DRIVING LICENCE' },
  { value: 'PAN_CARD', label: 'PAN Card', ocr: 'PAN' },
  { value: 'VOTER_ID', label: 'Election Voter ID', ocr: 'VOTER ID' },
] as const;

export type IdProofValue = {
  idProofType: string;
  idProofNumber: string;
  idProofName: string;
};

export function idProofErrors(value: IdProofValue): Record<string, string> {
  const next: Record<string, string> = {};
  const number = value.idProofNumber.trim();
  if (number.length < 4 || number.length > 30) next.idProofNumber = 'Enter the ID proof number.';
  else if (/^\d{12}$/.test(number.replace(/\D/g, ''))) next.idProofNumber = 'Aadhaar is not accepted.';
  if (!value.idProofName.trim()) next.idProofName = 'Enter the name on the ID proof.';
  return next;
}

type Extracted = IdProofValue & { visitorName: string; notice: string };

export function IdProofFields({
  value,
  errors,
  endpoint,
  onChange,
  onExtracted,
}: {
  value: IdProofValue;
  errors?: Record<string, string>;
  endpoint: '/public/ocr' | '/visitor-registrations/ocr';
  onChange: (next: IdProofValue) => void;
  onExtracted?: (result: Extracted) => void;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  async function read(file: File | null) {
    setError('');
    setNote('');
    if (!file) return;
    if (file.size > 8_000_000) {
      setError('The ID file is too large (max 8 MB).');
      return;
    }
    setBusy(true);
    try {
      const image = await fileToOcrDataUrl(file);
      if (image.startsWith('data:image/')) setPreview(image);
      else setPreview('');
      const documentType = OPTIONS.find((item) => item.value === value.idProofType)?.ocr ?? 'DRIVING LICENCE';
      const result = await api<{
        documentType: string;
        idProofType: string;
        idProofNumber: string;
        name: string;
        confidence: number | null;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ documentType, image }),
      });
      const next: IdProofValue = {
        idProofType: result.idProofType || value.idProofType,
        idProofNumber: result.idProofNumber || value.idProofNumber,
        idProofName: result.name || value.idProofName,
      };
      onChange(next);
      const confidence =
        typeof result.confidence === 'number' ? ` Confidence ${Math.round(result.confidence * 100)}%.` : '';
      const notice = `ID read from ${result.documentType}. Check the number and name.${confidence}`;
      setNote(notice);
      onExtracted?.({ ...next, visitorName: result.name || '', notice });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The ID could not be read. Type the number and name.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="field span-2 id-proof">
      <span>
        ID proof<span className="req"> *</span>
      </span>
      <div className="option-row">
        {OPTIONS.map((item) => {
          const selected = (value.idProofType || 'DRIVING_LICENCE') === item.value;
          return (
            <button
              key={item.value}
              type="button"
              className={`option-card${selected ? ' is-selected' : ''}`}
              aria-pressed={selected}
              onClick={() => {
                setPreview('');
                setNote('');
                setError('');
                onChange({ idProofType: item.value, idProofNumber: '', idProofName: '' });
              }}
            >
              <span className="option-copy">
                <strong>{item.label}</strong>
              </span>
            </button>
          );
        })}
      </div>
      <div className="id-proof-actions">
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => cameraRef.current?.click()}>
          Photograph the ID
        </button>
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
          Choose an ID file
        </button>
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            event.target.value = '';
            void read(file);
          }}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*,application/pdf"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            event.target.value = '';
            void read(file);
          }}
        />
      </div>
      {busy ? <p className="field-hint">Reading the ID…</p> : null}
      {preview ? <img className="id-proof-preview" src={preview} alt="ID proof" /> : null}
      {note ? <p className="field-hint">{note}</p> : null}
      {error || errors?.ocr ? <span className="field-error">{error || errors?.ocr}</span> : null}
      <label className="field">
        <span>
          ID proof number<span className="req"> *</span>
        </span>
        <input
          value={value.idProofNumber}
          placeholder="Filled from the ID"
          onChange={(event) => onChange({ ...value, idProofNumber: event.target.value })}
        />
        {errors?.idProofNumber ? <span className="field-error">{errors.idProofNumber}</span> : null}
      </label>
      <label className="field">
        <span>
          Name on ID proof<span className="req"> *</span>
        </span>
        <input
          value={value.idProofName}
          placeholder="Filled from the ID"
          onChange={(event) => onChange({ ...value, idProofName: event.target.value })}
        />
        {errors?.idProofName ? <span className="field-error">{errors.idProofName}</span> : null}
      </label>
    </div>
  );
}

async function fileToOcrDataUrl(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  const pdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  if (pdf) return readAsDataUrl(file);
  try {
    const bitmap = await createImageBitmap(file);
    const max = 1600;
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('unreadable');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    if (file.type === 'image/jpeg' || file.type === 'image/png' || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.png')) {
      return readAsDataUrl(file);
    }
    throw new ApiError(400, 'Upload a JPG, PNG, or PDF of the ID.');
  }
}

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new ApiError(400, 'The ID file could not be read.'));
    reader.readAsDataURL(file);
  });
}
