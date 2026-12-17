'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { LocationFilter, locationQuery, useScopedLocation } from '../../../components/location';
import { useStaff } from '../../../components/staff';
import { ApiError, api } from '../../../lib/api';

type Visit = {
  id: string;
  locationName: string;
  registrationNo: string;
  name: string;
  mobile: string;
  company: string;
  hostName: string;
  purpose: string;
  visitDate: string;
  arrivalTime: string;
  status: 'OPEN' | 'CHECKED_IN' | 'CHECKED_OUT';
  checkedInAt: string | null;
  validUntil: string;
  expired: boolean;
  needsHost: boolean;
  hostRejected: boolean;
};

const STATUS_LABEL: Record<Visit['status'], string> = {
  OPEN: 'Expected',
  CHECKED_IN: 'On site',
  CHECKED_OUT: 'Checked out',
};

function statusTone(label: string) {
  if (label === 'On site') return 'status good';
  if (label === 'Expected') return 'status info';
  return 'status';
}

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

export default function OnSitePage() {
  const me = useStaff();
  const allowed = me.user.permissions.includes('visitors.checkin');
  const videoRef = useRef<HTMLVideoElement>(null);
  const [token, setToken] = useState('');
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Visit | null>(null);
  const [results, setResults] = useState<Visit[]>([]);
  const [inside, setInside] = useState<Visit[]>([]);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const scanning = useRef(false);
  const [picked, setPicked] = useState('');
  const locationId = useScopedLocation(picked);

  useEffect(() => {
    if (!allowed) return;
    api<{ visits: Visit[] }>(`/visitor-registrations/on-site?${locationQuery(locationId)}`)
      .then((data) => setInside(data.visits))
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong.'))
      .finally(() => setLoading(false));
    setResults([]);
  }, [allowed, locationId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    return () => {
      video.srcObject = null;
    };
  }, [stream]);

  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [stream]);

  async function refreshInside() {
    const data = await api<{ visits: Visit[] }>(`/visitor-registrations/on-site?${locationQuery(locationId)}`);
    setInside(data.visits);
  }

  async function lookup(event?: FormEvent) {
    event?.preventDefault();
    setError('');
    setFound(null);
    if (token.trim().length < 20) {
      setError('Paste the pass code.');
      return;
    }
    setBusy(true);
    try {
      setFound(await findByToken(token.trim()));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (query.trim().length < 2) {
      setError('Type at least 2 characters.');
      return;
    }
    setBusy(true);
    try {
      const data = await api<{ visits: Visit[] }>(
        `/visitor-registrations/search?q=${encodeURIComponent(query.trim())}&${locationQuery(locationId)}`,
      );
      setResults(data.visits);
      if (!data.visits.length) setError('No visit matches.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function startScan() {
    setError('');
    const DetectorCtor = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => Detector })
      .BarcodeDetector;
    if (!DetectorCtor || !navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot scan. Paste the pass code.');
      return;
    }
    try {
      const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      scanning.current = true;
      setStream(next);
      const detector = new DetectorCtor({ formats: ['qr_code'] });
      const read = async () => {
        if (!scanning.current) return;
        const video = videoRef.current;
        if (!video || video.readyState < 2) {
          window.setTimeout(read, 300);
          return;
        }
        try {
          const codes = await detector.detect(video);
          const raw = codes[0]?.rawValue?.trim();
          if (raw) {
            scanning.current = false;
            next.getTracks().forEach((track) => track.stop());
            setStream(null);
            setToken(raw);
            setBusy(true);
            try {
              setFound(await findByToken(raw));
              setError('');
            } catch (err) {
              setError(err instanceof ApiError ? err.message : 'Something went wrong.');
            } finally {
              setBusy(false);
            }
            return;
          }
        } catch {
          scanning.current = false;
          setError('The camera could not read a code.');
          next.getTracks().forEach((track) => track.stop());
          setStream(null);
          return;
        }
        window.setTimeout(read, 300);
      };
      window.setTimeout(read, 400);
    } catch {
      setError('The camera could not be started.');
    }
  }

  function stopScan() {
    scanning.current = false;
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
  }

  async function act(visit: Visit, action: 'check-in' | 'check-out', fromToken: boolean) {
    setError('');
    setBusy(true);
    try {
      const body = fromToken ? { token: token.trim() } : { registrationId: visit.id };
      const result = await api<{ visit: Visit }>(`/visitor-registrations/${action}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setFound(result.visit);
      setResults((current) => current.map((row) => (row.id === result.visit.id ? result.visit : row)));
      await refreshInside();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) return <p>You do not have access to this page.</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>On site</h1>
          <p className="lede">Check a visitor in or out, and see who is inside.</p>
        </div>
      </div>
      <div className="panel panel-pad">
        <LocationFilter value={picked} onChange={setPicked} />
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      <form className="panel panel-pad" onSubmit={lookup}>
        <label className="field">
          <span>Pass code</span>
          <input value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" />
        </label>
        <div className="actions" style={{ marginTop: 12 }}>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            Look up
          </button>
          {stream ? (
            <button className="btn btn-secondary" type="button" onClick={stopScan}>
              Stop camera
            </button>
          ) : (
            <button className="btn btn-secondary" type="button" onClick={startScan}>
              Scan
            </button>
          )}
        </div>
        {stream ? (
          <div className="photo-frame" style={{ marginTop: 12 }}>
            <video ref={videoRef} autoPlay playsInline muted />
          </div>
        ) : null}
        {found ? (
          <VisitActions visit={found} busy={busy} onAct={(action) => act(found, action, action === 'check-in')} />
        ) : null}
      </form>
      <form className="search-row" onSubmit={search} style={{ marginTop: 16 }}>
        <label className="field">
          <span>Search</span>
          <input
            value={query}
            placeholder="Name, mobile, or registration number"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button className="btn btn-secondary" type="submit" disabled={busy}>
          Search
        </button>
      </form>
      {results.length ? (
        <div className="panel">
          <table>
            <thead>
              <tr>
                <th>Visitor</th>
                <th>Number</th>
                <th>Location</th>
                <th>Host</th>
                <th>Date</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {results.map((visit) => (
                <tr key={visit.id}>
                  <td>
                    {visit.name}
                    <div className="muted">{visit.company}</div>
                  </td>
                  <td className="mono">{visit.registrationNo}</td>
                  <td>{visit.locationName}</td>
                  <td>{visit.hostName}</td>
                  <td>
                    {visit.visitDate} {visit.arrivalTime}
                  </td>
                  <td>
                    <span className={statusTone(STATUS_LABEL[visit.status])}>{STATUS_LABEL[visit.status]}</span>
                  </td>
                  <td>
                    <VisitActions visit={visit} busy={busy} onAct={(action) => act(visit, action, false)} compact />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <section className="panel">
        <h2 className="panel-title">On site now</h2>
        {loading ? <p>Loading…</p> : null}
        {!loading && inside.length === 0 ? <p>No visitors are inside.</p> : null}
        {inside.length ? (
          <table>
            <thead>
              <tr>
                <th>Visitor</th>
                <th>Company</th>
                <th>Location</th>
                <th>Host</th>
                <th>Purpose</th>
                <th>In since</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {inside.map((visit) => (
                <tr key={visit.id}>
                  <td>{visit.name}</td>
                  <td>{visit.company}</td>
                  <td>{visit.locationName}</td>
                  <td>{visit.hostName}</td>
                  <td>{visit.purpose}</td>
                  <td className="mono">{formatSince(visit.checkedInAt)}</td>
                  <td>
                    <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => act(visit, 'check-out', false)}>
                      Check out
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </section>
    </>
  );
}

function VisitActions({
  visit,
  busy,
  compact,
  onAct,
}: {
  visit: Visit;
  busy: boolean;
  compact?: boolean;
  onAct: (action: 'check-in' | 'check-out') => void;
}) {
  if (visit.status === 'CHECKED_OUT') {
    return compact ? <span className="muted">Checked out</span> : <p className="hint">This visit is already checked out.</p>;
  }
  if (visit.status === 'OPEN' && visit.hostRejected) {
    return compact ? <span className="muted">Rejected</span> : <p className="hint">The host rejected this visit.</p>;
  }
  if (visit.status === 'OPEN' && visit.needsHost) {
    return compact ? <span className="muted">Waiting</span> : <p className="hint">This visit is waiting for the host.</p>;
  }
  if (visit.status === 'OPEN' && visit.expired) {
    return compact ? <span className="muted">Expired</span> : <p className="hint">This pass has expired.</p>;
  }
  if (visit.status === 'OPEN') {
    return (
      <div className={compact ? undefined : 'actions'} style={compact ? undefined : { marginTop: 12 }}>
        {!compact ? (
          <p className="hint">
            {visit.name}, {visit.company}. {visit.registrationNo}. Host {visit.hostName}.
          </p>
        ) : null}
        <button className="btn btn-primary" type="button" disabled={busy} onClick={() => onAct('check-in')}>
          Check in
        </button>
      </div>
    );
  }
  return (
    <div className={compact ? undefined : 'actions'} style={compact ? undefined : { marginTop: 12 }}>
      {!compact ? <p className="hint">{visit.name} is on site.</p> : null}
      <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => onAct('check-out')}>
        Check out
      </button>
    </div>
  );
}

async function findByToken(token: string) {
  const data = await api<{ visit: Visit }>('/visitor-registrations/lookup', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
  return data.visit;
}

function formatSince(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }).format(date);
}
