'use client';

import { useEffect, useState } from 'react';
import { PassPreview, PassSheet } from '../../components/pass-sheet';
import { Purpose, VisitorForm } from '../../components/visitor-form';
import { api } from '../../lib/api';

export default function RegisterPage() {
  const [mode, setMode] = useState<'choice' | 'form' | 'pass'>('choice');
  const [appHint, setAppHint] = useState('');
  const [purposes, setPurposes] = useState<Purpose[]>([]);
  const [formError, setFormError] = useState('');
  const [pass, setPass] = useState<PassPreview | null>(null);
  const [photo, setPhoto] = useState('');

  useEffect(() => {
    api<{ purposes: Purpose[] }>('/public/purposes')
      .then((data) => setPurposes(data.purposes))
      .catch(() => setFormError('The registration form could not be loaded.'));
  }, []);

  function openApp() {
    setAppHint('');
    window.location.href = 'viman://register';
    window.setTimeout(() => {
      setAppHint('If the app did not open, register on this phone.');
    }, 1200);
  }

  return (
    <main className="phone-page">
      <p className="wordmark">Viman</p>
      {mode === 'choice' ? (
        <>
          <h1>Register your visit</h1>
          <p className="lede">Use the VIMAN app if it is installed, or register on this phone.</p>
          <div className="choice-stack">
            <button className="btn btn-primary" type="button" onClick={openApp}>
              Open the VIMAN app
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => setMode('form')}>
              Register on this phone
            </button>
          </div>
          {appHint ? <p className="hint">{appHint}</p> : null}
          {formError ? <p className="form-error">{formError}</p> : null}
          <p className="hint">
            <a className="linkish" href="/visit">
              Visitor entrance
            </a>
          </p>
        </>
      ) : null}
      {mode === 'form' ? (
        <VisitorForm
          heading="Register on this phone"
          purposes={purposes}
          onBack={() => setMode('choice')}
          onPass={(next, nextPhoto) => {
            setPass(next);
            setPhoto(nextPhoto);
            setMode('pass');
          }}
        />
      ) : null}
      {mode === 'pass' && pass ? (
        <>
          <h1>Your pass</h1>
          <p className="lede">Print this visitor ID, or show it at reception.</p>
          <PassSheet pass={pass} photoSrc={photo} onClose={() => setMode('choice')} />
        </>
      ) : null}
    </main>
  );
}
