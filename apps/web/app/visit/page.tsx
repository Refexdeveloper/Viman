'use client';

import { FormEvent, useEffect, useState } from 'react';
import { PassPreview, PassSheet } from '../../components/pass-sheet';
import { Purpose, VisitorDraft, VisitorForm } from '../../components/visitor-form';
import { ApiError, api } from '../../lib/api';

type MatchRow = { id: string; name: string; mobileMasked: string };
type Opened = {
  proof: string;
  visitor: { name: string; mobile: string; email: string; company: string; photo: string };
  visit: {
    purposeId: string;
    customPurpose: string;
    hostEmployeeId: string;
    hostName: string;
    department: string;
    visitorCount: number;
    visitDate: string;
    arrivalTime: string;
    remarks: string;
  } | null;
};

export default function VisitPage() {
  const [mode, setMode] = useState<'choice' | 'new' | 'find' | 'form' | 'pass'>('choice');
  const [purposes, setPurposes] = useState<Purpose[]>([]);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<MatchRow[]>([]);
  const [picked, setPicked] = useState<MatchRow | null>(null);
  const [mobile, setMobile] = useState('');
  const [findError, setFindError] = useState('');
  const [checking, setChecking] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [pass, setPass] = useState<PassPreview | null>(null);
  const [photo, setPhoto] = useState('');

  useEffect(() => {
    api<{ purposes: Purpose[] }>('/public/purposes')
      .then((data) => setPurposes(data.purposes))
      .catch(() => setLoadError('The registration form could not be loaded.'));
  }, []);

  useEffect(() => {
    const name = query.trim();
    if (name.length < 2 || (picked && name === picked.name)) {
      setRows([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api<{ visitors: MatchRow[] }>(`/public/visitors?q=${encodeURIComponent(name)}`)
        .then((data) => {
          if (cancelled) return;
          setRows(data.visitors);
          setFindError(data.visitors.length ? '' : 'No visitor matches.');
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setFindError(err instanceof ApiError ? err.message : 'Something went wrong.');
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, picked]);

  async function confirmMobile(event: FormEvent) {
    event.preventDefault();
    if (!picked) return;
    setChecking(true);
    setFindError('');
    try {
      const data = await api<Opened>('/public/visitors/match', {
        method: 'POST',
        body: JSON.stringify({ visitorId: picked.id, mobile: mobile.trim() }),
      });
      setOpened(data);
      setMode('form');
    } catch (err) {
      setOpened(null);
      setFindError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setChecking(false);
    }
  }

  const draft: Partial<VisitorDraft> | undefined = opened
    ? {
        name: opened.visitor.name,
        mobile: opened.visitor.mobile,
        email: opened.visitor.email,
        company: opened.visitor.company,
        ...(opened.visit
          ? {
              purposeId: opened.visit.purposeId,
              customPurpose: opened.visit.customPurpose,
              hostEmployeeId: opened.visit.hostEmployeeId,
              hostName: opened.visit.hostName,
              department: opened.visit.department,
              visitorCount: String(opened.visit.visitorCount),
              visitDate: opened.visit.visitDate,
              arrivalTime: opened.visit.arrivalTime,
              remarks: opened.visit.remarks,
            }
          : {}),
      }
    : undefined;

  return (
    <main className="phone-page">
      <p className="wordmark">Viman</p>
      {mode === 'choice' ? (
        <>
          <h1>Visitor entrance</h1>
          <p className="lede">Register a new visit, or update a visit you already made.</p>
          {loadError ? <p className="form-error">{loadError}</p> : null}
          <div className="choice-stack">
            <button className="btn btn-primary" type="button" onClick={() => setMode('new')}>
              New visitor
            </button>
            <button className="btn btn-secondary" type="button" onClick={() => setMode('find')}>
              Returning visitor
            </button>
          </div>
        </>
      ) : null}
      {mode === 'new' ? (
        <VisitorForm
          heading="New visitor"
          purposes={purposes}
          onBack={() => setMode('choice')}
          onPass={(next, nextPhoto) => {
            setPass(next);
            setPhoto(nextPhoto);
            setMode('pass');
          }}
        />
      ) : null}
      {mode === 'find' ? (
        <form onSubmit={confirmMobile} noValidate>
          <h1>Returning visitor</h1>
          <p className="lede">Search your name, then enter the mobile number you used before.</p>
          <label className="field">
            <span>Name</span>
            <input
              value={query}
              placeholder="Your name"
              onChange={(event) => {
                setQuery(event.target.value);
                setPicked(null);
                setOpened(null);
              }}
            />
          </label>
          {rows.length ? (
            <div className="host-results">
              {rows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => {
                    setPicked(row);
                    setQuery(row.name);
                    setRows([]);
                    setFindError('');
                  }}
                >
                  {row.name} · {row.mobileMasked}
                </button>
              ))}
            </div>
          ) : null}
          {picked ? (
            <label className="field">
              <span>Mobile number</span>
              <input value={mobile} inputMode="tel" onChange={(event) => setMobile(event.target.value)} />
            </label>
          ) : null}
          {findError ? <p className="form-error">{findError}</p> : null}
          <div className="actions" style={{ marginTop: 16 }}>
            <button className="btn btn-secondary" type="button" onClick={() => setMode('choice')}>
              Back
            </button>
            {picked ? (
              <button className="btn btn-primary" type="submit" disabled={checking}>
                {checking ? 'Checking…' : 'Continue'}
              </button>
            ) : null}
          </div>
        </form>
      ) : null}
      {mode === 'form' && opened ? (
        <VisitorForm
          key={opened.proof}
          heading="Returning visitor"
          purposes={purposes}
          initial={draft}
          storedPhoto={opened.visitor.photo}
          proof={opened.proof}
          onBack={() => setMode('find')}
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
