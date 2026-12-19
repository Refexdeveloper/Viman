'use client';

import { FormEvent, useEffect, useState } from 'react';
import { LocationFilter, useScopedLocation } from '../../../components/location';
import { useStaff } from '../../../components/staff';
import { ApiError, api } from '../../../lib/api';

type Purpose = { id: string; name: string };
type Host = { id: string; employeeCode: string; name: string; departmentName: string };
type Visit = {
  id: string;
  locationName: string;
  groupId: string | null;
  registrationNo: string;
  name: string;
  mobile: string;
  company: string;
  hostName: string;
  purpose: string;
  visitDate: string;
  arrivalTime: string;
  visitorCount: number;
  status: 'OPEN' | 'CHECKED_IN' | 'CHECKED_OUT';
};
type Report = {
  total: number;
  page: number;
  pageSize: number;
  purposes: Purpose[];
  visits: Visit[];
};

const STATUSES = [
  { value: '', label: 'Any status' },
  { value: 'EXPECTED', label: 'Expected' },
  { value: 'ON_SITE', label: 'On site' },
  { value: 'CHECKED_OUT', label: 'Checked out' },
];

export default function ReportsPage() {
  const me = useStaff();
  const canView = me.user.permissions.includes('reports.view');
  const today = todayInput();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [purposeId, setPurposeId] = useState('');
  const [status, setStatus] = useState('');
  const [hostQuery, setHostQuery] = useState('');
  const [hostId, setHostId] = useState('');
  const [hostName, setHostName] = useState('');
  const [hosts, setHosts] = useState<Host[]>([]);
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(canView);
  const [downloading, setDownloading] = useState(false);
  const [picked, setPicked] = useState('');
  const locationId = useScopedLocation(picked);

  function params(nextPage: number) {
    const search = new URLSearchParams();
    if (locationId) search.set('locationId', locationId);
    if (from) search.set('from', from);
    if (to) search.set('to', to);
    if (purposeId) search.set('purposeId', purposeId);
    if (hostId) search.set('hostId', hostId);
    if (status) search.set('status', status);
    search.set('page', String(nextPage));
    return search;
  }

  async function load(nextPage: number) {
    const next = await api<Report>(`/reports?${params(nextPage)}`);
    setData(next);
  }

  useEffect(() => {
    if (!canView) return;
    setLoading(true);
    load(1)
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong.'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, locationId]);

  function chooseLocation(next: string) {
    setPicked(next);
    // A host belongs to one location, so a host chosen for another one no longer applies.
    setHostId('');
    setHostName('');
    setHosts([]);
  }

  function onFilter(event: FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    load(1)
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong.'))
      .finally(() => setLoading(false));
  }

  async function downloadCsv() {
    setError('');
    setDownloading(true);
    try {
      const search = params(1);
      search.delete('page');
      const response = await fetch(`/backend/reports/export?${search}`, {
        credentials: 'include',
        signal: AbortSignal.timeout(40_000),
      });
      if (!response.ok) {
        let message = 'The report could not be downloaded.';
        try {
          const data = (await response.json()) as { message?: string };
          if (data.message) message = data.message;
        } catch {
          // The error body is not JSON.
        }
        throw new ApiError(response.status, message);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const fromDay = from || todayInput();
      const toDay = to || fromDay;
      link.href = url;
      link.download = `viman-reports-${fromDay}-to-${toDay}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The report could not be downloaded.');
    } finally {
      setDownloading(false);
    }
  }

  async function searchHosts() {
    setError('');
    if (hostQuery.trim().length < 2) {
      setError('Type at least 2 characters.');
      return;
    }
    try {
      const result = await api<{ hosts: Host[] }>(
        `/reports/hosts?q=${encodeURIComponent(hostQuery.trim())}${locationId ? `&locationId=${encodeURIComponent(locationId)}` : ''}`,
      );
      setHosts(result.hosts);
      if (!result.hosts.length) setError('No active host matches.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    }
  }

  if (!canView) return <p>You do not have access to this page.</p>;

  const purposes = data?.purposes ?? [];
  const visits = data?.visits ?? [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p className="lede">Visits for the dates you choose.</p>
        </div>
        <button className="btn btn-secondary" type="button" onClick={() => void downloadCsv()} disabled={downloading}>
          {downloading ? 'Downloading…' : 'Download CSV'}
        </button>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      <form className="panel panel-pad filters" onSubmit={onFilter}>
        <LocationFilter value={picked} onChange={chooseLocation} />
        <label className="field">
          <span>From</span>
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label className="field">
          <span>To</span>
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <label className="field">
          <span>Purpose</span>
          <select value={purposeId} onChange={(event) => setPurposeId(event.target.value)}>
            <option value="">Any purpose</option>
            {purposes.map((purpose) => (
              <option key={purpose.id} value={purpose.id}>
                {purpose.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            {STATUSES.map((item) => (
              <option key={item.value || 'any'} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span>Host</span>
          <div className="search-row">
            <input value={hostQuery} placeholder="Name or code" onChange={(event) => setHostQuery(event.target.value)} />
            <button className="btn btn-secondary" type="button" onClick={searchHosts}>
              Search
            </button>
          </div>
          {hostName ? <p className="hint">Selected: {hostName}</p> : null}
          {hosts.length ? (
            <div className="host-results">
              {hosts.map((host) => (
                <button
                  key={host.id}
                  type="button"
                  onClick={() => {
                    setHostId(host.id);
                    setHostName(host.name);
                    setHosts([]);
                  }}
                >
                  {host.name} · {host.employeeCode}
                </button>
              ))}
            </div>
          ) : null}
          {hostId ? (
            <button
              className="linkish"
              type="button"
              onClick={() => {
                setHostId('');
                setHostName('');
              }}
            >
              Clear host
            </button>
          ) : null}
        </div>
        <button className="btn btn-primary" type="submit">
          Apply
        </button>
      </form>
      {loading ? <p>Loading…</p> : null}
      {!loading && data ? (
        <div className="panel">
          {visits.length === 0 ? (
            <p>No visits in this range.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Visitor</th>
                  <th>Location</th>
                  <th>Host</th>
                  <th>Purpose</th>
                  <th>Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {visits.map((visit) => (
                  <tr key={visit.id}>
                    <td className="mono">{visit.registrationNo}</td>
                    <td>
                      {visit.name}
                      <div className="muted">{visit.company}</div>
                    </td>
                    <td>{visit.locationName}</td>
                    <td>{visit.hostName}</td>
                    <td>{visit.purpose}</td>
                    <td>
                      {visit.visitDate} {visit.arrivalTime}
                    </td>
                    <td>
                      <span className={statusTone(statusLabel(visit))}>{statusLabel(visit)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {data.total > data.pageSize ? (
            <div className="pager">
              <button className="btn btn-secondary" type="button" disabled={data.page <= 1} onClick={() => load(data.page - 1)}>
                Previous
              </button>
              <span>
                Page {data.page} of {Math.ceil(data.total / data.pageSize)}
              </span>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={data.page >= Math.ceil(data.total / data.pageSize)}
                onClick={() => load(data.page + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function statusTone(label: string) {
  if (label === 'On site') return 'status good';
  if (label === 'Expected') return 'status info';
  return 'status';
}

function statusLabel(visit: Visit) {
  if (visit.status === 'CHECKED_IN') return 'On site';
  if (visit.status === 'CHECKED_OUT') return 'Checked out';
  return 'Expected';
}

function todayInput() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const date = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${date}`;
}
