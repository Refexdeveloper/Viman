'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { Logo } from './brand';
import { isVisitorDesk, StaffMe } from './staff';
import { ApiError, api } from '../lib/api';

/**
 * Staff sign-in. With a location (Towers, Bazullah Office) it is that location's sign-in page,
 * and only accounts that belong to that location, or to every location, can get in.
 */
export function SignInForm({ locationCode, locationName }: { locationCode?: string; locationName?: string }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<StaffMe>('/auth/me')
      .then((me) => router.replace(isVisitorDesk(me) ? '/visitors' : '/dashboard'))
      .catch(() => setReady(true));
  }, [router]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const nextEmailError = email.trim() ? '' : 'Enter an email.';
    const nextPasswordError = password ? '' : 'Enter a password.';
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setFormError('');
    if (nextEmailError || nextPasswordError) return;
    setBusy(true);
    try {
      await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(locationCode ? { locationCode } : {}),
        }),
      });
      const me = await api<StaffMe>('/auth/me');
      router.replace(isVisitorDesk(me) ? '/visitors' : '/dashboard');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  }

  if (!ready) return <p className="canvas">Loading…</p>;

  return (
    <main className="sign-in">
      <form className="sign-in-panel" onSubmit={onSubmit} noValidate>
        <Logo className="brand-logo-lg" />
        <h1>{locationName ? `${locationName} sign-in` : 'Sign in'}</h1>
        <p className="lede">
          {locationName ? `Viman visitor desk for ${locationName}.` : 'Viman staff sign-in.'}
        </p>
        {formError ? <p className="form-error">{formError}</p> : null}
        <label className="field">
          <span>Email</span>
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          {emailError ? <span className="field-error">{emailError}</span> : null}
        </label>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {passwordError ? <span className="field-error">{passwordError}</span> : null}
        </label>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}
