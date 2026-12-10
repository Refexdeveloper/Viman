'use client';

import { useEffect, useState } from 'react';
import { ApiError, api } from '../../../lib/api';
import { useStaff } from '../../../components/staff';

type Dashboard = {
  today: number;
  onSite: number;
  expected: number;
  waitingForApproval: number;
  rejected: number;
  checkedOut: number;
  onSiteNow: { id: string; visitor: string; host: string; company: string; since: string }[];
};

function formatSince(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

const FIGURES: { key: keyof Omit<Dashboard, 'onSiteNow'>; label: string; tone: string }[] = [
  { key: 'today', label: 'Today', tone: 'ember' },
  { key: 'onSite', label: 'On site', tone: 'green' },
  { key: 'expected', label: 'Expected', tone: 'blue' },
  { key: 'waitingForApproval', label: 'Waiting for approval', tone: 'ember' },
  { key: 'rejected', label: 'Rejected', tone: 'red' },
  { key: 'checkedOut', label: 'Checked out', tone: 'blue' },
];

export default function DashboardPage() {
  const me = useStaff();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!me.user.permissions.includes('dashboard.view')) {
      setError('You do not have access to this page.');
      return;
    }
    api<Dashboard>('/dashboard')
      .then(setData)
      .catch((err: unknown) => {
        setError(err instanceof ApiError ? err.message : 'Something went wrong.');
      });
  }, [me.user.permissions]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="lede">Counts for today.</p>
        </div>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {!data && !error ? <p>Loading…</p> : null}
      {data ? (
        <>
          <div className="figures">
            {FIGURES.map((figure) => (
              <div className={`figure ${figure.tone}`} key={figure.key}>
                <div className="figure-label">{figure.label}</div>
                <div className="figure-value">{data[figure.key]}</div>
              </div>
            ))}
          </div>
          <section className="panel">
            <h2 className="panel-title">On site now</h2>
            {data.onSiteNow.length === 0 ? (
              <p>No visitors are inside.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Visitor</th>
                    <th>Host</th>
                    <th>Company</th>
                    <th>In since</th>
                  </tr>
                </thead>
                <tbody>
                  {data.onSiteNow.map((row) => (
                    <tr key={row.id}>
                      <td>{row.visitor}</td>
                      <td>{row.host}</td>
                      <td>{row.company}</td>
                      <td className="mono">{formatSince(row.since)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}
