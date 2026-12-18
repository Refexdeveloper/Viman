'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Logo } from '../../components/brand';
import { PassSheet } from '../../components/pass-sheet';
import { PhoneField } from '../../components/phone-field';
import { PassBundle, Purpose, SiteOption, VisitorDraft, VisitorForm } from '../../components/visitor-form';
import { ApiError, api } from '../../lib/api';

type MatchRow = { id: string; name: string; mobileMasked: string; mobileMatch?: boolean };
type Opened = {
  proof: string;
  visitor: { name: string; mobile: string; email: string; personalEmail: string; company: string; photo: string };
  visit: {
    locationId: string;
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
  const [locations, setLocations] = useState<SiteOption[]>([]);
  const [locationId, setLocationId] = useState('');
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<MatchRow[]>([]);
  const [picked, setPicked] = useState<MatchRow | null>(null);
  const [mobile, setMobile] = useState('');
  const [findError, setFindError] = useState('');
  const [checking, setChecking] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [bundle, setBundle] = useState<PassBundle | null>(null);

  useEffect(() => {
    api<{ purposes: Purpose[] }>('/public/purposes')
      .then((data) => setPurposes(data.purposes))
      .catch(() => setLoadError('The registration form could not be loaded.'));
    api<{ locations: SiteOption[] }>('/public/locations')
      .then((data) => {
        setLocations(data.locations);
        const code = new URLSearchParams(window.location.search).get('location')?.toLowerCase();
        const match = data.locations.find((location) => location.code.toLowerCase() === code);
        if (match) setLocationId(match.id);
      })
      .catch(() => setLoadError('The registration form could not be loaded.'));
  }, []);

  useEffect(() => {
    const name = query.trim();
    if (name.length < 2 || (picked && (name === picked.name || name === mobile))) {
      setRows([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api<{ visitors: MatchRow[] }>(`/public/visitors?q=${encodeURIComponent(name)}`)
        .then(async (data) => {
          if (cancelled) return;
          // Full mobile typed: unlock details in one step when there is an exact match.
          const exact = data.visitors.find((row) => row.mobileMatch);
          if (exact) {
            setRows([]);
            setPicked(exact);
            setMobile(name);
            setFindError('');
            setChecking(true);
            try {
              const openedRow = await api<Opened>('/public/visitors/match', {
                method: 'POST',
                body: JSON.stringify({ visitorId: exact.id, mobile: name.trim() }),
              });
              if (cancelled) return;
              setOpened(openedRow);
              setMode('form');
            } catch (err) {
              if (cancelled) return;
              setFindError(err instanceof ApiError ? err.message : 'Something went wrong.');
            } finally {
              if (!cancelled) setChecking(false);
            }
            return;
          }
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
  }, [query, picked, mobile]);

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
        email: opened.visitor.email || opened.visitor.personalEmail || '',
        personalEmail: '',
        company: opened.visitor.company,
        ...(opened.visit
          ? {
              locationId: opened.visit.locationId,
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
          : { locationId }),
      }
    : undefined;

  return (
    <main className="visit-shell">
      <div className="visit-card">
      <Logo />
      {mode === 'choice' ? (
        <>
          <p className="visit-kicker">Visitor ID assigned when you submit</p>
          <h1>Visitor entrance</h1>
          <p className="lede">Register a new visit, or continue as a returning visitor.</p>
          {loadError ? <p className="form-error">{loadError}</p> : null}
          <div className="choice-row">
            <button className="option-card" type="button" onClick={() => setMode('new')}>
              <span className="option-icon" aria-hidden>
                <PersonPlusIcon />
              </span>
              <span className="option-copy">
                <strong>New visitor</strong>
                <small>First visit at this site</small>
              </span>
            </button>
            <button className="option-card" type="button" onClick={() => setMode('find')}>
              <span className="option-icon" aria-hidden>
                <PersonCheckIcon />
              </span>
              <span className="option-copy">
                <strong>Returning visitor</strong>
                <small>We already have your details</small>
              </span>
            </button>
          </div>
        </>
      ) : null}
      {mode === 'new' ? (
        <VisitorForm
          heading="New visitor"
          purposes={purposes}
          locations={locations}
          initial={{ locationId }}
          onBack={() => setMode('choice')}
          onPass={(next) => {
            setBundle(next);
            setMode('pass');
          }}
        />
      ) : null}
      {mode === 'find' ? (
        <form className="visit-form" onSubmit={confirmMobile} noValidate>
          <p className="visit-kicker">Visitor ID assigned when you submit</p>
          <h1>Returning visitor</h1>
          <p className="lede">Search by name or mobile. Your saved details fill in when we find you.</p>
          <label className="field">
            <span>
              Name or mobile <em className="req">*</em>
            </span>
            <div className="search-input">
              <SearchIcon />
              <input
                value={query}
                placeholder="Search by name or mobile..."
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPicked(null);
                  setOpened(null);
                  setMobile('');
                }}
              />
            </div>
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
            <PhoneField required label="Confirm mobile number" value={mobile} onChange={setMobile} />
          ) : null}
          {findError ? <p className="form-error">{findError}</p> : null}
          {checking ? <p className="hint">Looking up your details…</p> : null}
          <div className="actions visit-actions">
            <button className="btn btn-secondary" type="button" onClick={() => setMode('choice')}>
              Back
            </button>
            {picked ? (
              <button className="btn btn-primary" type="submit" disabled={checking}>
                {checking ? 'Checking…' : 'Show my details'}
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
          locations={locations}
          initial={draft}
          storedPhoto={opened.visitor.photo}
          proof={opened.proof}
          onBack={() => setMode('find')}
          onPass={(next) => {
            setBundle(next);
            setMode('pass');
          }}
        />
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

function SearchIcon() {
  return (
    <svg className="search-glyph" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path d="M20 20l-3.2-3.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function PersonPlusIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <circle cx="10" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4.5 19.2c.8-2.8 2.8-4.2 5.5-4.2s4.7 1.4 5.5 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18 8.5v5M15.5 11h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function PersonCheckIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <circle cx="10" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4.5 19.2c.8-2.8 2.8-4.2 5.5-4.2 1.2 0 2.3.3 3.2.9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M14.5 15.2 16.6 17.3 21 12.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
