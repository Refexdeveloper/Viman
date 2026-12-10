import { createHash, randomBytes } from 'crypto';
import QRCode from 'qrcode';

export const VALIDITY_KEY = 'qr_validity_hours';
export const DEFAULT_VALIDITY_HOURS = 12;

export function newToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function cleanToken(value: string) {
  const token = value.trim();
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return '';
  return token;
}

export function arrivalMoment(visitDate: Date, arrivalTime: string) {
  const day = visitDate.toISOString().slice(0, 10);
  const [year, month, date] = day.split('-').map(Number);
  const [hour, minute] = arrivalTime.split(':').map(Number);
  return new Date(year, month - 1, date, hour, minute, 0, 0);
}

export function validUntil(visitDate: Date, arrivalTime: string, hours: number) {
  return new Date(arrivalMoment(visitDate, arrivalTime).getTime() + hours * 60 * 60 * 1000);
}

export function readValidityHours(value: string | undefined) {
  const hours = Number(value);
  if (!Number.isInteger(hours) || hours < 1 || hours > 72) return DEFAULT_VALIDITY_HOURS;
  return hours;
}

export function qrDataUrl(token: string) {
  return QRCode.toDataURL(token, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 240,
  });
}
