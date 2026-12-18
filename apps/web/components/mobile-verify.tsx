'use client';

import { useEffect, useState } from 'react';
import { ApiError, api } from '../lib/api';
import { isForeignMobile } from '../lib/phone';

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Indian numbers get an SMS. Any other number gets the same code by email.
 * The registration can be saved only after the typed code matches.
 */
export function MobileVerify({
  mobile,
  email,
  canSend,
  verified,
  onVerified,
}: {
  mobile: string;
  email: string;
  /** False until the number looks valid. */
  canSend: boolean;
  verified: boolean;
  onVerified: (proof: string, code: string) => void;
}) {
  const foreign = isForeignMobile(mobile);
  const mailOk = MAIL.test(email.trim());
  const [sent, setSent] = useState(false);
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [error, setError] = useState('');
  const [rejected, setRejected] = useState(false);

  useEffect(() => {
    setSent(false);
    setCode('');
    setError('');
    setRejected(false);
  }, [mobile]);

  useEffect(() => {
    if (!foreign) return;
    setSent(false);
    setCode('');
    setError('');
    setRejected(false);
  }, [email, foreign]);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((current) => current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function send() {
    if (foreign && !mailOk) {
      setError('Enter the mail id. The code is sent to that address.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api<{ resendAfterSeconds: number; channel?: string }>('/public/otp/send', {
        method: 'POST',
        body: JSON.stringify({
          mobile: mobile.trim(),
          ...(foreign ? { email: email.trim() } : {}),
        }),
      });
      setSent(true);
      setChannel(result.channel === 'email' ? 'email' : 'sms');
      setCode('');
      setWait(result.resendAfterSeconds);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ mobileProof: string }>('/public/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile: mobile.trim(), otp: code.trim() }),
      });
      setRejected(false);
      onVerified(result.mobileProof, code.trim());
    } catch (err) {
      setRejected(true);
      setError(err instanceof ApiError ? err.message : 'That code is not right.');
    } finally {
      setBusy(false);
    }
  }

  if (verified) {
    return (
      <div className="otp-matched">
        <p>{foreign ? 'Email verified' : 'Mobile verified'}</p>
      </div>
    );
  }

  const sendLabel = foreign ? 'Send email code' : 'Send SMS code';
  const ready = canSend && (!foreign || mailOk);

  return (
    <div className="otp-box">
      {foreign && !mailOk ? <p className="field-hint">Enter the mail id. The code is sent to that address.</p> : null}
      {!sent ? (
        <button className="btn btn-secondary" type="button" disabled={!ready || busy} onClick={send}>
          {busy ? 'Sending…' : sendLabel}
        </button>
      ) : (
        <>
          <p className="otp-sent">{channel === 'email' ? 'Email is sent' : 'SMS is sent'}</p>
          <label className={`field${rejected ? ' otp-bad' : ''}`}>
            <span>OTP</span>
            <input
              value={code}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="6 digit code"
              aria-invalid={rejected}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, ''));
                setRejected(false);
                setError('');
              }}
            />
          </label>
          <div className="actions">
            <button className="btn btn-secondary" type="button" disabled={!ready || busy || wait > 0} onClick={send}>
              {wait > 0 ? `Resend in ${wait}s` : 'Resend'}
            </button>
            <button className="btn btn-primary" type="button" disabled={busy || code.length !== 6} onClick={verify}>
              {busy ? 'Checking…' : 'Verify'}
            </button>
          </div>
        </>
      )}
      {error ? <p className="field-error">{error}</p> : null}
    </div>
  );
}
