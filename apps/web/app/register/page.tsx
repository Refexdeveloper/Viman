'use client';

import { useEffect, useMemo, useState } from 'react';
import { Logo } from '../../components/brand';
import { PassSheet } from '../../components/pass-sheet';
import { PassBundle, Purpose, SiteOption, VisitorForm } from '../../components/visitor-form';
import { api } from '../../lib/api';

export default function RegisterPage() {
  const [mode, setMode] = useState<'choice' | 'form' | 'pass' | 'done'>('choice');
  const [appHint, setAppHint] = useState('');
  const [purposes, setPurposes] = useState<Purpose[]>([]);
  const [locations, setLocations] = useState<SiteOption[]>([]);
  const [locationId, setLocationId] = useState('');
  const [formError, setFormError] = useState('');
  const [bundle, setBundle] = useState<PassBundle | null>(null);
  const [fromQr, setFromQr] = useState(false);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('location')?.toLowerCase() ?? '';
    if (code) setFromQr(true);
    let cancelled = false;

    async function load(attempt = 0): Promise<void> {
      try {
        const [purposeData, locationData] = await Promise.all([
          api<{ purposes: Purpose[] }>('/public/purposes'),
          api<{ locations: SiteOption[] }>('/public/locations'),
        ]);
        if (cancelled) return;
        setPurposes(purposeData.purposes);
        setLocations(locationData.locations);
        const match = locationData.locations.find((location) => location.code.toLowerCase() === code);
        if (code && match) {
          setLocationId(match.id);
          setMode('form');
          setFormError('');
        } else if (code) {
          setFormError('This registration link does not match a location.');
        }
        setBooting(false);
      } catch {
        if (cancelled) return;
        // A scan can land while the API is restarting. Keep trying before showing an error.
        if (attempt < 8) {
          await new Promise((resolve) => window.setTimeout(resolve, 1000));
          return load(attempt + 1);
        }
        setFormError('The registration form could not be loaded.');
        setBooting(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const locationCode = useMemo(() => {
    const chosen = locations.find((location) => location.id === locationId);
    return chosen?.code?.toLowerCase() ?? '';
  }, [locations, locationId]);

  function openApp() {
    setAppHint('');
    const params = new URLSearchParams();
    if (locationCode) params.set('location', locationCode);
    // App talks through the same hosted web origin + /backend rewrite — no separate API URL.
    params.set('api', `${window.location.origin}/backend`);
    window.location.href = `viman://register?${params.toString()}`;
    window.setTimeout(() => {
      setAppHint('If the app did not open, continue registering on this phone.');
    }, 1200);
  }

  const chosen = locations.find((location) => location.id === locationId);

  if (booting) {
    return (
      <main className="visit-shell">
        <div className="visit-card">
          <Logo />
          <p>Loading the form…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="visit-shell">
      <div className="visit-card">
        <Logo />
        {mode === 'choice' ? (
          <>
            <p className="visit-kicker">Visitor ID assigned when you submit</p>
            <h1>Register your visit</h1>
            {chosen ? <p className="location-fixed">{chosen.name}</p> : null}
            <p className="lede">Use the VIMAN app if it is installed, or register on this phone.</p>
            {fromQr && formError ? (
              <button className="btn btn-primary" type="button" onClick={() => window.location.reload()}>
                Try again
              </button>
            ) : null}
            <div className="choice-row">
              <button className="option-card" type="button" onClick={openApp}>
                <span className="option-icon" aria-hidden>
                  <PhoneIcon />
                </span>
                <span className="option-copy">
                  <strong>Open the VIMAN app</strong>
                  <small>Continues with this location automatically</small>
                </span>
              </button>
              <button className="option-card" type="button" onClick={() => setMode('form')}>
                <span className="option-icon" aria-hidden>
                  <FormIcon />
                </span>
                <span className="option-copy">
                  <strong>Register on this phone</strong>
                  <small>Fill the form in the browser</small>
                </span>
              </button>
            </div>
            {appHint ? <p className="hint">{appHint}</p> : null}
            {formError ? <p className="form-error">{formError}</p> : null}
            <p className="hint">
              Returning visitor?{' '}
              <a className="linkish" href="/visit">
                Look up your name or mobile
              </a>
            </p>
          </>
        ) : null}
        {mode === 'form' ? (
          <VisitorForm
            heading="Register your visit"
            purposes={purposes}
            locations={locations}
            initial={{ locationId }}
            lockLocation={fromQr}
            hideBack={fromQr}
            onBack={() => setMode('choice')}
            onPass={(next) => {
              setBundle(next);
              setMode(fromQr ? 'done' : 'pass');
            }}
          />
        ) : null}
        {mode === 'done' && bundle ? (
          <div className="dialog-back">
            <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="saved-title">
              <h2 id="saved-title">Registration saved</h2>
              <p>Visitor ID {bundle.pass.registrationNo}. You can close this page.</p>
              <div className="actions">
                <button className="btn btn-primary" type="button" onClick={() => window.close()}>
                  Close
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {mode === 'pass' && bundle ? (
          <>
            <p className="visit-kicker">Show this at reception</p>
            <h1>{bundle.more.length ? 'Your group passes' : 'Your pass'}</h1>
            <p className="lede">Print these visitor IDs, or show them at reception.</p>
            <PassSheet pass={bundle.pass} photoSrc={bundle.photo} signatureSrc={bundle.signature} more={bundle.more} onClose={() => setMode('choice')} />
          </>
        ) : null}
      </div>
    </main>
  );
}

function PhoneIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <rect x="7" y="3" width="10" height="18" rx="2.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M11 18h2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function FormIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <path d="M7 3.5h7.2L19 8.2V20.5H7V3.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path
        d="M14 3.8V8.2H18.4M9.5 12.2h5.5M9.5 15.5h5.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
