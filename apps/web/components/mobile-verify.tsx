'use client';

import { useEffect, useState } from 'react';
import { ApiError, api } from '../lib/api';

/**
 * Asks the visitor to prove they hold the mobile number: we text a 6 digit code, they type it back.
 * Calls onVerified with a proof the registration sends along. Changing the number clears it.
 */
export function MobileVerify({
  mobile,
  canSend,
  verified,
  onVerified,
}: {
  mobile: string;
  /** False until the number looks valid. */
  canSend: boolean;
  verified: boolean;
  onVerified: (proof: string, code: string) => void;
}) {
  const [sent, setSent] = useState(false);
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [error, setError] = useState('');

  // A different number needs its own code.
  useEffect(() => {
    setSent(false);
    setCode('');
    setError('');
  }, [mobile]);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((current) => current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function send() {
    setBusy(true);
    setError('');
    try {
      const result = await api<{ resendAfterSeconds: number; channel?: string }>('/public/otp/send', {
        method: 'POST',
        body: JSON.stringify({ mobile: mobile.trim() }),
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
      onVerified(result.mobileProof, code.trim());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (verified) {
    return (
      <div className="otp-matched">
        <p>Code matched</p>
        <p className="otp-code">{code}</p>
      </div>
    );
  }

  return (
    <div className="otp-box">
      {!sent ? (
        <button className="btn btn-secondary" type="button" disabled={!canSend || busy} onClick={send}>
          {busy ? 'Sending…' : 'Send code to this mobile'}
        </button>
      ) : (
        <>
          <p className="otp-sent">{channel === 'email' ? 'Email is sent' : 'SMS is sent'}</p>
          <label className="field">
            <span>6 digit code</span>
            <input
              value={code}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            />
          </label>
          <div className="actions">
            <button className="btn btn-primary" type="button" disabled={busy || code.length !== 6} onClick={verify}>
              {busy ? 'Checking…' : 'Verify'}
            </button>
            <button className="btn btn-secondary" type="button" disabled={busy || wait > 0} onClick={send}>
              {wait > 0 ? `Resend in ${wait}s` : 'Resend'}
            </button>
          </div>
        </>
      )}
      {error ? <p className="field-error">{error}</p> : null}
    </div>
  );
}
