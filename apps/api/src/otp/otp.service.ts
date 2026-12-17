import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { parse } from 'dotenv';
import { readFile } from 'fs/promises';
import { normalizeMobile, parsePhone, smsMobile } from '../common/phone';
import { integrationEnvPath } from '../env-file';
import { MailService } from '../mail/mail.service';
import { DIAL4SMS_SEND_PATH } from '../settings/dial4sms';

type SmsConfig = { baseUrl: string; apiKey: string; clientId: string; senderId: string; templateId: string };
type Pending = { salt: string; hash: string; expires: number; attempts: number; sentAt: number; email?: string };
type Proof = { mobile: string; email?: string; salt: string; hash: string; expires: number };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CODE_LIFETIME_MS = 10 * 60 * 1000;
const PROOF_LIFETIME_MS = 30 * 60 * 1000;
const RESEND_AFTER_MS = 30 * 1000;
const MAX_WRONG_CODES = 5;
const MAX_SENDS_PER_MOBILE = 5; // per hour
const MAX_REQUESTS_PER_IP = 12; // per 15 minutes

/**
 * Proves that a visitor holds the contact they typed.
 * An Indian number gets an SMS. Any other number gets the same code by email,
 * because the SMS service does not deliver outside India.
 * The code is kept only as a salted hash, in memory, and is never logged.
 */
@Injectable()
export class OtpService {
  private readonly log = new Logger('Otp');
  private readonly pending = new Map<string, Pending>();
  private readonly sends = new Map<string, number[]>();
  private readonly proofs = new Map<string, Proof>();
  private readonly ipHits = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly mail: MailService) {}

  /** Mobile verification is asked for only when the SMS service is set up. */
  async isRequired() {
    return (await this.readConfig()) !== null;
  }

  async mailReady() {
    return this.mail.isConfigured();
  }

  async send(rawMobile: string, rawEmail: string | undefined, ip: string) {
    this.log.log('OTP send called.');
    this.guardIp(ip);
    const mobile = normalizeMobile(rawMobile);
    if (!mobile) {
      this.log.warn('OTP send stopped: the mobile number was not valid.');
      throw new BadRequestException('Enter a valid mobile number.');
    }
    const india = parsePhone(mobile)?.dial === '91';
    const config = india ? await this.readConfig() : null;
    if (india && !config) throw new ServiceUnavailableException('Mobile verification is not available.');
    const email = (rawEmail ?? '').trim().toLowerCase();
    if (!india) {
      if (!(await this.mail.isConfigured())) {
        throw new ServiceUnavailableException('This number cannot receive an SMS, and email is not set up.');
      }
      if (!EMAIL.test(email)) {
        throw new BadRequestException('Enter the work email. The code is sent there, because an SMS cannot be sent to this number.');
      }
    }
    this.prune();

    const now = Date.now();
    const earlier = this.pending.get(mobile);
    if (earlier && now - earlier.sentAt < RESEND_AFTER_MS) {
      const wait = Math.ceil((RESEND_AFTER_MS - (now - earlier.sentAt)) / 1000);
      throw new HttpException(`Wait ${wait} seconds before asking for another code.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    const recent = (this.sends.get(mobile) ?? []).filter((at) => now - at < 60 * 60 * 1000);
    if (recent.length >= MAX_SENDS_PER_MOBILE) {
      throw new HttpException('Too many codes were sent to this number. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = String(randomInt(100000, 1000000));
    const salt = randomBytes(8).toString('hex');
    const hash = hashCode(salt, code);
    if (india) await this.deliver(config!, mobile, code);
    else await this.deliverEmail(email, code);
    for (const [key, row] of this.proofs) if (row.mobile === mobile) this.proofs.delete(key);
    this.pending.set(mobile, {
      salt,
      hash,
      expires: now + CODE_LIFETIME_MS,
      attempts: 0,
      sentAt: now,
      email: india ? undefined : email,
    });
    this.sends.set(mobile, [...recent, now]);
    return { sent: true, channel: india ? 'sms' : 'email', resendAfterSeconds: RESEND_AFTER_MS / 1000 };
  }

  /** Returns a proof only when the typed code is the one that was sent. */
  verify(rawMobile: string, code: string, ip: string) {
    this.guardIp(ip);
    const mobile = normalizeMobile(rawMobile);
    if (!mobile) throw new BadRequestException('Enter a valid mobile number.');
    const typed = code.trim();
    if (!/^\d{6}$/.test(typed)) throw new BadRequestException('Enter the 6 digit code.');
    this.prune();
    const row = this.pending.get(mobile);
    if (!row) throw new BadRequestException('Ask for a new code.');
    if (row.attempts >= MAX_WRONG_CODES) {
      this.pending.delete(mobile);
      throw new BadRequestException('Too many wrong codes. Ask for a new code.');
    }
    row.attempts += 1;
    if (!sameCode(row.salt, row.hash, typed)) {
      this.log.warn('The code did not match.');
      throw new BadRequestException('That code is not right.');
    }
    this.pending.delete(mobile);
    const mobileProof = randomBytes(24).toString('hex');
    this.proofs.set(mobileProof, {
      mobile,
      email: row.email,
      salt: row.salt,
      hash: row.hash,
      expires: Date.now() + PROOF_LIFETIME_MS,
    });
    return { mobileProof };
  }

  /**
   * Registration is accepted only when this proof was issued for the mobile number
   * and the typed code is still the one that was sent.
   */
  assertMatches(proof: string | undefined, rawMobile: string, rawEmail: string | undefined, rawCode: string | undefined) {
    const mobile = normalizeMobile(rawMobile);
    const typed = (rawCode ?? '').trim();
    if (!/^\d{6}$/.test(typed)) throw new BadRequestException('Enter the 6 digit code.');
    if (!proof || !mobile) throw new BadRequestException('Verify the code before saving.');
    const row = this.proofs.get(proof);
    if (!row || row.expires < Date.now()) {
      if (proof) this.proofs.delete(proof);
      throw new BadRequestException('That code has expired. Ask for a new code.');
    }
    if (row.mobile !== mobile) throw new BadRequestException('Verify the code for this mobile number.');
    const email = (rawEmail ?? '').trim().toLowerCase();
    if (row.email && row.email !== email) {
      throw new BadRequestException('The code was sent to a different email. Ask for a new code.');
    }
    if (!sameCode(row.salt, row.hash, typed)) throw new BadRequestException('That code is not right.');
  }

  forget(proof: string | undefined) {
    if (proof) this.proofs.delete(proof);
  }

  private async deliver(config: SmsConfig, mobile: string, code: string) {
    // The approved template text. Only the OTP token changes.
    const message = `Hi Visitor, Thanks for the registration. Use the following one-time password (OTP) to sign in to the VIMAN App. OTP Token: ${code} REFEX`;
    // India is sent as 10 digits, the same way the Dial4SMS link does. A 91 prefix is rejected.
    const destination = smsMobile(mobile) || smsMobile(`+91${mobile}`);
    if (!destination) throw new BadRequestException('Enter a valid mobile number.');
    const query = new URLSearchParams({
      SenderId: config.senderId,
      Message: message,
      MobileNumbers: destination,
      TemplateId: config.templateId,
      ApiKey: config.apiKey,
      ClientId: config.clientId,
    });
    // Spaces must stay %20. A plus sign is read as a space and the template no longer matches.
    const encoded = query.toString().replace(/\+/g, '%20');
    const url = `${config.baseUrl}${DIAL4SMS_SEND_PATH}?${encoded}`;
    let response: Response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    } catch {
      this.log.warn('The SMS service could not be reached.');
      throw new ServiceUnavailableException('The code could not be sent. Try again.');
    }
    const text = await response.text();
    let body: { ErrorCode?: unknown; ErrorDescription?: unknown; Data?: unknown } = {};
    let parsed = false;
    try {
      body = JSON.parse(text) as typeof body;
      parsed = true;
    } catch {
      body = {};
    }
    const errorCode = Number(body.ErrorCode);
    const item = Array.isArray(body.Data) ? (body.Data[0] as { MessageErrorCode?: unknown; MessageErrorDescription?: unknown } | undefined) : undefined;
    const itemCode = item?.MessageErrorCode === undefined || item?.MessageErrorCode === null ? 0 : Number(item.MessageErrorCode);
    const itemReason = typeof item?.MessageErrorDescription === 'string' ? item.MessageErrorDescription.slice(0, 80) : '';
    if (!response.ok || !parsed || !Number.isFinite(errorCode) || errorCode !== 0 || !Number.isFinite(itemCode) || itemCode !== 0) {
      const reason = itemReason || (typeof body.ErrorDescription === 'string' ? body.ErrorDescription.slice(0, 80) : 'no reason given');
      const code = Number.isFinite(errorCode) ? String(errorCode) : 'none';
      this.log.warn(`The SMS service refused the message (HTTP ${response.status}, code ${code}, ${reason}).`);
      throw new ServiceUnavailableException('The code could not be sent. Try again.');
    }
    this.log.log('The SMS service accepted the code.');
  }

  private async deliverEmail(email: string, code: string) {
    const text = [
      `Your one-time code for VIMAN visitor registration is ${code}.`,
      'It expires in 10 minutes.',
      'If you did not ask for this code, ignore this email.',
    ].join('\n');
    const html =
      `<p>Your one-time code for VIMAN visitor registration is <b>${code}</b>.</p>` +
      '<p>It expires in 10 minutes.</p>' +
      '<p>If you did not ask for this code, ignore this email.</p>';
    await this.mail.send({ to: [email], subject: 'VIMAN visitor code', text, html });
    this.log.log('The code was sent by email.');
  }

  private async readConfig(): Promise<SmsConfig | null> {
    let env: Record<string, string>;
    try {
      env = parse(await readFile(integrationEnvPath(), 'utf8'));
    } catch {
      return null;
    }
    const baseUrl = (env.SMS_BASE_URL ?? '').trim().replace(/\/+$/, '');
    const apiKey = (env.SMS_API_KEY ?? '').trim();
    const clientId = (env.SMS_CLIENT_ID ?? '').trim();
    const senderId = (env.SMS_SENDER_ID ?? '').trim();
    const templateId = (env.SMS_TEMPLATE_ID ?? '').trim();
    if (!/^https:\/\//i.test(baseUrl) || !apiKey || !clientId || !senderId || !templateId) return null;
    return { baseUrl, apiKey, clientId, senderId, templateId };
  }

  private guardIp(ip: string) {
    const now = Date.now();
    const key = ip || 'unknown';
    const row = this.ipHits.get(key);
    if (!row || row.resetAt < now) {
      this.ipHits.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
      return;
    }
    row.count += 1;
    if (row.count > MAX_REQUESTS_PER_IP) {
      throw new HttpException('Too many attempts. Wait and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private prune() {
    const now = Date.now();
    for (const [key, row] of this.pending) if (row.expires < now) this.pending.delete(key);
    for (const [key, row] of this.proofs) if (row.expires < now) this.proofs.delete(key);
    for (const [key, row] of this.ipHits) if (row.resetAt < now) this.ipHits.delete(key);
  }
}

function hashCode(salt: string, code: string) {
  return createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function sameCode(salt: string, hash: string, typed: string) {
  const given = Buffer.from(hashCode(salt, typed));
  const expected = Buffer.from(hash);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
