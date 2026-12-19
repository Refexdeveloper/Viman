'use client';

import { useEffect, useState } from 'react';
import { ApiError, api } from '../../../lib/api';
import { LocationFilter, locationQuery, useScopedLocation } from '../../../components/location';
import { currentFinancialYear, PeriodFilter, PeriodValue } from '../../../components/period-filter';
import { useStaff } from '../../../components/staff';

type Purpose = { id: string; name: string };
type Host = { id: string; employeeCode: string; name: string; departmentName: string };
type Dashboard = {
  from: string | null;
  to: string | null;
  periodLabel: string;
  /** Client-side friendly period label (FY / halves / etc.). */
  displayPeriod?: string;
  today: number;
  onSite: number;
  expected: number;
  checkedOut: number;
  purposes: Purpose[];
  visits?: VisitRow[];
  onSiteNow: { id: string; visitor: string; host: string; company: string; since: string; locationName: string }[];
};

type VisitRow = {
  id: string;
  visitor: string;
  host: string;
  company: string;
  locationName: string;
  purposeName: string;
  status: string;
  visitDate: string;
  since: string;
  groups: string[];
};

type Insight = {
  key: keyof Pick<Dashboard, 'today' | 'onSite' | 'expected' | 'checkedOut'>;
  label: string;
  hint: (data: Dashboard) => string;
  detail: (data: Dashboard) => string;
  tone: 'teal' | 'blue' | 'green' | 'rose';
  icon: string;
  fill: (data: Dashboard) => number;
};

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function pct(part: number, whole: number) {
  if (whole <= 0) return 0;
  return Math.min(100, Math.round((part / whole) * 100));
}

function initialOf(name: string) {
  const letter = name.trim().charAt(0).toUpperCase();
  return letter || 'V';
}

const INSIGHTS: Insight[] = [
  {
    key: 'today',
    label: 'Visitors',
    hint: () => 'All visits in this period',
    detail: (data) => `${pct(data.today, data.today)}% of ${data.today} total`,
    tone: 'teal',
    icon: 'today',
    fill: (data) => (data.today > 0 ? 100 : 0),
  },
  {
    key: 'expected',
    label: 'Scheduled visitors',
    hint: () => 'Not checked in yet',
    detail: (data) => `${pct(data.expected, data.today)}% of ${data.today} total`,
    tone: 'blue',
    icon: 'expected',
    fill: (data) => pct(data.expected, data.today),
  },
  {
    key: 'onSite',
    label: 'On site',
    hint: () => 'Checked in now',
    detail: (data) => `${pct(data.onSite, data.today)}% of ${data.today} total`,
    tone: 'green',
    icon: 'onsite',
    fill: (data) => pct(data.onSite, data.today),
  },
  {
    key: 'checkedOut',
    label: 'Checked out',
    hint: () => 'Left during this period',
    detail: (data) => `${pct(data.checkedOut, data.today)}% of ${data.today} total`,
    tone: 'rose',
    icon: 'done',
    fill: (data) => pct(data.checkedOut, data.today),
  },
];

export default function DashboardPage() {
  const me = useStaff();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState('');
  const [period, setPeriod] = useState<PeriodValue>(currentFinancialYear);
  const [purposeId, setPurposeId] = useState('');
  const [hostId, setHostId] = useState('');
  const [hostName, setHostName] = useState('');
  const [hostQuery, setHostQuery] = useState('');
  const [hosts, setHosts] = useState<Host[]>([]);
  const [focus, setFocus] = useState('visitors');
  const [visitQuery, setVisitQuery] = useState('');
  const locationId = useScopedLocation(picked);
  const siteLabel =
    me.user.location?.name ?? (picked ? me.locations.find((l) => l.id === picked)?.name : null) ?? 'All locations';

  useEffect(() => {
    if (!me.user.permissions.includes('dashboard.view')) {
      setError('You do not have access to this page.');
      return;
    }
    setError('');
    const params = new URLSearchParams();
    if (locationId) params.set('locationId', locationId);
    if (period.from && period.to) {
      params.set('from', period.from);
      params.set('to', period.to);
    }
    if (purposeId) params.set('purposeId', purposeId);
    if (hostId) params.set('hostId', hostId);
    api<Dashboard>(`/dashboard?${params}`)
      .then((result) => setData({ ...result, displayPeriod: period.label }))
      .catch((err: unknown) => {
        setError(err instanceof ApiError ? err.message : 'Something went wrong.');
      });
  }, [me.user.permissions, locationId, period.from, period.to, period.label, purposeId, hostId]);

  useEffect(() => {
    const q = hostQuery.trim();
    if (q.length < 2 || (hostId && q === hostName)) {
      setHosts([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api<{ hosts: Host[] }>(`/dashboard/hosts?q=${encodeURIComponent(q)}&${locationQuery(locationId)}`)
        .then((result) => {
          if (!cancelled) setHosts(result.hosts);
        })
        .catch(() => {
          if (!cancelled) setHosts([]);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hostQuery, hostId, hostName, locationId]);

  function chooseLocation(next: string) {
    setPicked(next);
    setHostId('');
    setHostName('');
    setHostQuery('');
    setHosts([]);
  }

  return (
    <div className="dash">
      <section className="dash-hero">
        <div className="dash-hello">
          <div className="dash-avatar" aria-hidden>
            {initialOf(me.user.name)}
          </div>
          <div>
            <h1>
              {greeting()}, {me.user.name}
            </h1>
            <p className="lede">
              Logged in as {me.user.role}
              {me.user.location ? ` · ${me.user.location.name}` : ''}
            </p>
          </div>
        </div>
        <div className="dash-filterbar">
          <div className="dash-slot">
            <span className="dash-slot-label">Location</span>
            <div className="dash-pill">
              <SlotIcon name="building" />
              <LocationFilter plain value={picked} onChange={chooseLocation} allLabel="All locations" />
              {me.user.location ? null : <Caret />}
            </div>
          </div>
          <div className="dash-slot">
            <span className="dash-slot-label">Purpose</span>
            <div className="dash-pill">
              <SlotIcon name="grid" />
              <select aria-label="Purpose" value={purposeId} onChange={(event) => setPurposeId(event.target.value)}>
                <option value="">All purposes</option>
                {(data?.purposes ?? []).map((purpose) => (
                  <option key={purpose.id} value={purpose.id}>
                    {purpose.name}
                  </option>
                ))}
              </select>
              <Caret />
            </div>
          </div>
          <div className="dash-slot">
            <span className="dash-slot-label">Period</span>
            <PeriodFilter bare value={period} onChange={setPeriod} />
          </div>
          <div className="dash-slot">
            <span className="dash-slot-label">Host</span>
            <div className="dash-pill">
              <SlotIcon name="user" />
              <input
                aria-label="Host"
                value={hostQuery}
                placeholder="All hosts"
                onChange={(event) => {
                  setHostQuery(event.target.value);
                  if (hostId) {
                    setHostId('');
                    setHostName('');
                  }
                }}
              />
            </div>
            {hosts.length ? (
              <div className="host-results dash-host-results">
                <button
                  type="button"
                  onClick={() => {
                    setHostId('');
                    setHostName('');
                    setHostQuery('');
                    setHosts([]);
                  }}
                >
                  All hosts
                </button>
                {hosts.map((host) => (
                  <button
                    key={host.id}
                    type="button"
                    onClick={() => {
                      setHostId(host.id);
                      setHostName(host.name);
                      setHostQuery(host.name);
                      setHosts([]);
                    }}
                  >
                    {host.name} · {host.departmentName}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {error ? <p className="form-error">{error}</p> : null}
      {!data && !error ? <p>Loading…</p> : null}

      {data ? (
        <>
          <div className="dash-section-head">
            <h2>Visitor insights</h2>
            <p className="hint">
              {siteLabel} · {data.displayPeriod ?? data.periodLabel}
              {purposeId ? ` · ${data.purposes.find((p) => p.id === purposeId)?.name ?? 'Purpose'}` : ''}
              {hostId ? ` · ${hostName}` : ''}
            </p>
          </div>

          <div className="insight-grid">
            {INSIGHTS.map((insight) => {
              const count = data[insight.key];
              const fill = insight.fill(data);
              const group = insight.key === 'today' ? 'visitors' : insight.key;
              const selected = focus === group;
              return (
                <button
                  type="button"
                  className={`insight-card ${insight.tone}${selected ? ' is-on' : ''}`}
                  key={insight.key}
                  aria-pressed={selected}
                  onClick={() => setFocus(selected ? 'visitors' : group)}
                >
                  <div className="insight-top">
                    <span className={`insight-icon ${insight.tone}`} aria-hidden>
                      <InsightIcon name={insight.icon} />
                    </span>
                    <div>
                      <h3>{insight.label}</h3>
                      <p>{insight.hint(data)}</p>
                    </div>
                  </div>
                  <div className="insight-body">
                    <div className="insight-value">{count}</div>
                    <div className="insight-spark" aria-hidden>
                      {[40, 70, 48, 88, 56, 96, 64].map((height, index) => (
                        <span key={index} style={{ height: `${Math.max(8, Math.round((height * fill) / 100) || 8)}%` }} />
                      ))}
                    </div>
                  </div>
                  <div className="insight-meter">
                    <div className="insight-bar" aria-hidden>
                      <span style={{ width: `${fill}%` }} />
                    </div>
                    <span className="insight-pct">{fill}%</span>
                  </div>
                  <p className="insight-detail">{insight.detail(data)}</p>
                </button>
              );
            })}
          </div>

          <RecentVisits
            visits={data.visits ?? []}
            focus={focus}
            query={visitQuery}
            counts={{ visitors: data.today, expected: data.expected, onSite: data.onSite, checkedOut: data.checkedOut }}
            onFocus={setFocus}
            onQuery={setVisitQuery}
          />
        </>
      ) : null}
    </div>
  );
}

function RecentVisits({
  visits,
  focus,
  query,
  counts,
  onFocus,
  onQuery,
}: {
  visits: VisitRow[];
  focus: string;
  query: string;
  counts: Record<string, number>;
  onFocus: (next: string) => void;
  onQuery: (next: string) => void;
}) {
  const needle = query.trim().toLowerCase();
  const rows = visits.filter((row) => {
    if (focus && !row.groups.includes(focus)) return false;
    if (!needle) return true;
    return [row.visitor, row.host, row.company, row.purposeName, row.locationName, row.visitDate].join(' ').toLowerCase().includes(needle);
  });
  const chips = [
    ['visitors', 'All', counts.visitors],
    ['expected', 'Scheduled visitors', counts.expected],
    ['onSite', 'On site', counts.onSite],
    ['checkedOut', 'Checked out', counts.checkedOut],
  ] as const;
  return (
    <section className="panel dash-table">
      <div className="panel-pad dash-table-head">
        <div className="dash-recent-title">
          <span className="insight-icon teal" aria-hidden>
            <InsightIcon name="today" />
          </span>
          <div>
            <h2 className="panel-title">Recent visits</h2>
            <p className="hint">The visits behind the cards for this period</p>
          </div>
        </div>
      </div>
      <div className="visit-toolbar">
        <label className="visit-search">
          <span className="sr-only">Search visits</span>
          <input value={query} placeholder="Search visitor, host, company..." onChange={(event) => onQuery(event.target.value)} />
        </label>
        <div className="visit-chips">
          {chips.map(([id, label, count]) => (
            <button key={id} type="button" className={focus === id ? 'on' : ''} onClick={() => onFocus(id)}>
              {label} <b>{count}</b>
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="panel-pad">No visits in this view.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Visitor</th>
              <th>Host</th>
              <th>Company</th>
              <th>Purpose</th>
              <th>Location</th>
              <th>Date</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.visitor}</td>
                <td>{row.host}</td>
                <td>{row.company}</td>
                <td>{row.purposeName}</td>
                <td>{row.locationName}</td>
                <td className="mono">{row.visitDate}</td>
                <td>{statusLabel(row.status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function statusLabel(status: string) {
  if (status === 'CHECKED_IN') return 'On site';
  if (status === 'CHECKED_OUT') return 'Checked out';
  if (status === 'OPEN') return 'Scheduled visitor';
  return status;
}

function Caret() {
  return (
    <svg className="dash-caret" viewBox="0 0 20 20" width="14" height="14" aria-hidden>
      <path d="M5.5 7.5 10 12l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SlotIcon({ name }: { name: 'building' | 'grid' | 'user' }) {
  if (name === 'grid') {
    return (
      <svg className="dash-slot-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden>
        <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  if (name === 'user') {
    return (
      <svg className="dash-slot-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden>
        <circle cx="12" cy="8" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M5.5 19.2a6.5 6.5 0 0 1 13 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="dash-slot-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden>
      <path d="M4 20V8.5L12 4l8 4.5V20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 20v-6h6v6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function InsightIcon({ name }: { name: string }) {
  if (name === 'expected') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v4.2l2.6 1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === 'onsite') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="8" />
        <path d="m8.4 12.2 2.4 2.4 4.8-5.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === 'done') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M6 4.5h8.2L19 9v10.2a1.3 1.3 0 0 1-1.3 1.3H6.3A1.3 1.3 0 0 1 5 19.2V5.8A1.3 1.3 0 0 1 6.3 4.5H6Z" strokeLinejoin="round" />
        <path d="m9.2 13.2 1.8 1.8 3.8-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M7 3.5h7.2L19 8.2V20a1.2 1.2 0 0 1-1.2 1.2H7A1.2 1.2 0 0 1 5.8 20V4.7A1.2 1.2 0 0 1 7 3.5Z" strokeLinejoin="round" />
      <path d="M14 3.8V8h4.2M8.5 12.5h7M8.5 16h5" strokeLinecap="round" />
    </svg>
  );
}
