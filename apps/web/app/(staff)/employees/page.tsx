'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Dialog } from '../../../components/dialog';
import { LocationFilter, useScopedLocation } from '../../../components/location';
import { useStaff } from '../../../components/staff';
import { ApiError, api } from '../../../lib/api';

type EmployeeRow = {
  id: string;
  employeeCode: string;
  name: string;
  departmentName: string;
  designation: string;
  email: string;
  mobile: string | null;
  location: string;
  locationId: string | null;
  siteName: string | null;
  canHost: boolean;
};

type EmployeeList = { total: number; page: number; pageSize: number; employees: EmployeeRow[] };

export default function EmployeesPage() {
  const me = useStaff();
  const canView = me.user.permissions.includes('employees.view');
  const canSync = me.user.permissions.includes('employees.sync');
  const [query, setQuery] = useState('');
  const [data, setData] = useState<EmployeeList | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(canView);
  const [confirming, setConfirming] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState(1);

  const [picked, setPicked] = useState('');
  const locationId = useScopedLocation(picked);

  async function load(q: string, nextPage: number) {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    params.set('page', String(nextPage));
    if (locationId) params.set('locationId', locationId);
    const next = await api<EmployeeList>(`/employees?${params}`);
    setData(next);
    setPage(next.page);
  }

  // Load again whenever the location changes, so the list always matches the chosen site.
  useEffect(() => {
    if (!canView) return;
    setLoading(true);
    setError('');
    load(query, 1)
      .catch((err: unknown) => {
        setData(null);
        setError(err instanceof ApiError ? err.message : 'Something went wrong.');
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, locationId]);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    load(query, 1)
      .catch((err: unknown) => {
        setData(null);
        setError(err instanceof ApiError ? err.message : 'Something went wrong.');
      })
      .finally(() => setLoading(false));
  }

  async function sync() {
    setSyncing(true);
    setError('');
    setNotice('');
    try {
      const result = await api<{ synced: number; canHost: number }>('/employees/sync', { method: 'POST' });
      setNotice(`Synced ${result.synced}. ${result.canHost} can host a visitor.`);
      setConfirming(false);
      await load(query, 1);
      setPage(1);
    } catch (err) {
      setConfirming(false);
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSyncing(false);
    }
  }

  if (!canView) return <p>You do not have access to this page.</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Employees</h1>
          <p className="lede">People loaded from the employee master.</p>
        </div>
        {canSync ? (
          <button className="btn btn-primary" type="button" disabled={syncing} onClick={() => setConfirming(true)}>
            {syncing ? 'Syncing…' : 'Sync'}
          </button>
        ) : null}
      </div>
      <form className="search-row" onSubmit={onSearch}>
        <LocationFilter value={picked} onChange={setPicked} />
        <label className="field">
          <span>Search</span>
          <input
            value={query}
            placeholder="Code, name, or department"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button className="btn btn-secondary" type="submit" disabled={loading}>
          Search
        </button>
      </form>
      {error ? <p className="form-error">{error}</p> : null}
      {notice ? <p className="hint">{notice}</p> : null}
      {loading ? <p>Loading…</p> : null}
      {!loading && data ? (
        <div className="panel">
          {data.employees.length === 0 ? (
            <p>{data.total === 0 ? 'No employees are loaded.' : 'No employees match that search.'}</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Department</th>
                  <th>Designation</th>
                  <th>Email</th>
                  <th>Mobile</th>
                  <th>Site</th>
                  <th>Location</th>
                  <th>Host</th>
                </tr>
              </thead>
              <tbody>
                {data.employees.map((row) => (
                  <tr key={row.id}>
                    <td className="mono">{row.employeeCode}</td>
                    <td>{row.name || '—'}</td>
                    <td>{row.departmentName || '—'}</td>
                    <td>{row.designation || '—'}</td>
                    <td>{row.email || '—'}</td>
                    <td>{row.mobile || '—'}</td>
                    <td>{row.siteName || '—'}</td>
                    <td>{row.location || '—'}</td>
                    <td>
                      <span className="status">
                        <span className={row.canHost ? 'dot active' : 'dot inactive'} />
                        {row.canHost ? 'Yes' : 'No'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {data.total > 0 ? (
            <div className="pager">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => {
                  setLoading(true);
                  load(query, page - 1)
                    .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong.'))
                    .finally(() => setLoading(false));
                }}
              >
                Previous
              </button>
              <span>
                Page {page} of {Math.max(1, Math.ceil(data.total / data.pageSize))}
              </span>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={page >= Math.ceil(data.total / data.pageSize) || loading}
                onClick={() => {
                  setLoading(true);
                  load(query, page + 1)
                    .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong.'))
                    .finally(() => setLoading(false));
                }}
              >
                Next
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {confirming ? (
        <Dialog
          title="Sync"
          body="Load employees from the employee master? People already stored stay in place if the master cannot be reached."
          confirmLabel="Sync"
          busy={syncing}
          onConfirm={sync}
          onClose={() => {
            if (!syncing) setConfirming(false);
          }}
        />
      ) : null}
    </>
  );
}
