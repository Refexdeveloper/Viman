'use client';

import { useEffect, useRef, useState } from 'react';

export type PeriodValue = {
  /** YYYY-MM-DD, or null for all time */
  from: string | null;
  to: string | null;
  label: string;
};

type Preset = 'today' | 'mtd' | 'qtd' | 'fy';
type View = 'weekly' | 'monthly' | 'year' | 'custom';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function iso(y: number, m0: number, d: number) {
  return `${y}-${pad(m0 + 1)}-${pad(d)}`;
}

function parseIso(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function todayIso() {
  const n = new Date();
  return iso(n.getFullYear(), n.getMonth(), n.getDate());
}

/** Indian fiscal year starts 1 April. The returned year is the April calendar year. */
function currentFyStartYear(now = new Date()) {
  return now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
}

function fyLabel(fyStartYear: number) {
  return `FY ${fyStartYear}-${String(fyStartYear + 1).slice(2)}`;
}

function formatShort(isoDay: string) {
  const [y, m, d] = isoDay.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

function monthLast(y: number, m0: number) {
  return new Date(y, m0 + 1, 0).getDate();
}

function currentQuarter(now = new Date()): { from: string; to: string } {
  const month = now.getMonth();
  const year = now.getFullYear();
  const startMonth = Math.floor(month / 3) * 3;
  return { from: iso(year, startMonth, 1), to: todayIso() };
}

export const ALL_TIME: PeriodValue = { from: null, to: null, label: 'All time' };

/** Current Indian financial year, from 1 April through today. */
export function currentFinancialYear(): PeriodValue {
  const start = currentFyStartYear();
  return { from: iso(start, 3, 1), to: todayIso(), label: fyLabel(start) };
}

export function PeriodFilter({
  value,
  onChange,
  bare = false,
}: {
  value: PeriodValue;
  onChange: (next: PeriodValue) => void;
  bare?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('year');
  const [customFrom, setCustomFrom] = useState(value.from ?? todayIso());
  const [customTo, setCustomTo] = useState(value.to ?? todayIso());
  const [customError, setCustomError] = useState('');
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const today = todayIso();
  const now = new Date();
  const preset = activePreset(value, today, now);

  function choosePreset(next: Preset) {
    if (next === 'today') {
      setView('custom');
      setCustomFrom(today);
      setCustomTo(today);
      setCustomError('');
      onChange({ from: today, to: today, label: 'Today' });
      return;
    }
    if (next === 'mtd') {
      setView('monthly');
      const from = iso(now.getFullYear(), now.getMonth(), 1);
      onChange({ from, to: today, label: `${MONTHS_LONG[now.getMonth()]} ${now.getFullYear()}` });
      return;
    }
    if (next === 'qtd') {
      const quarter = currentQuarter(now);
      setView('custom');
      setCustomFrom(quarter.from);
      setCustomTo(quarter.to);
      setCustomError('');
      onChange({ from: quarter.from, to: quarter.to, label: 'QTD' });
      return;
    }
    setView('year');
    onChange(currentFinancialYear());
  }

  function applyCustom() {
    if (!customFrom || !customTo) {
      setCustomError('Enter both dates.');
      return;
    }
    if (customTo < customFrom) {
      setCustomError('The to date must be on or after the from date.');
      return;
    }
    setCustomError('');
    const label = customFrom === customTo ? formatShort(customFrom) : `${formatShort(customFrom)} – ${formatShort(customTo)}`;
    onChange({ from: customFrom, to: customTo, label });
    setOpen(false);
  }

  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    const y = date.getFullYear();
    const m0 = date.getMonth();
    const from = iso(y, m0, 1);
    const isCurrent = index === 0;
    const to = isCurrent ? today : iso(y, m0, monthLast(y, m0));
    return {
      key: from,
      title: `${MONTHS_LONG[m0]} ${y}`,
      subtitle: isCurrent ? `1 ${MONTHS[m0]} ${y} → Today` : `1 ${MONTHS[m0]} ${y} → ${monthLast(y, m0)} ${MONTHS[m0]} ${y}`,
      from,
      to,
      current: isCurrent,
      label: `${MONTHS_LONG[m0]} ${y}`,
    };
  });

  const years = Array.from({ length: 6 }, (_, index) => {
    const start = currentFyStartYear(now) - index;
    const from = iso(start, 3, 1);
    const end = iso(start + 1, 2, 31);
    const current = index === 0;
    return {
      key: String(start),
      title: fyLabel(start),
      subtitle: current ? `1 Apr ${start} → Today` : `1 Apr ${start} → 31 Mar ${start + 1}`,
      from,
      to: current ? today : end,
      current,
      label: fyLabel(start),
    };
  });

  const weeks = Array.from({ length: 8 }, (_, index) => {
    const end = new Date(now);
    end.setDate(end.getDate() - index * 7);
    const start = new Date(end);
    const weekday = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - weekday);
    const from = iso(start.getFullYear(), start.getMonth(), start.getDate());
    const weekEnd = new Date(start);
    weekEnd.setDate(weekEnd.getDate() + 6);
    const capped = index === 0 ? parseIso(today) : weekEnd;
    const to = iso(capped.getFullYear(), capped.getMonth(), capped.getDate());
    return {
      key: from,
      title: index === 0 ? 'This week' : `Week of ${formatShort(from)}`,
      subtitle: index === 0 ? `${formatShort(from)} → Today` : `${formatShort(from)} → ${formatShort(iso(weekEnd.getFullYear(), weekEnd.getMonth(), weekEnd.getDate()))}`,
      from,
      to,
      current: index === 0,
      label: index === 0 ? 'This week' : `${formatShort(from)} – ${formatShort(to)}`,
    };
  });

  const list = view === 'monthly' ? months : view === 'year' ? years : view === 'weekly' ? weeks : [];

  return (
    <div className={bare ? 'period-filter period-filter-bare' : 'period-filter'} ref={root}>
      {bare ? null : <span className="period-filter-label">Period</span>}
      <button type="button" className={open ? 'period-trigger open' : 'period-trigger'} onClick={() => setOpen((current) => !current)}>
        <span className="period-trigger-icon" aria-hidden>
          <CalendarIcon />
        </span>
        <span className="period-trigger-text">{value.label}</span>
        <span className="period-trigger-caret" aria-hidden>
          ▾
        </span>
      </button>

      {open ? (
        <div className="period-pop">
          <p className="period-section">Choose period type</p>
          <div className="period-pills">
            {(
              [
                ['today', 'Today'],
                ['mtd', 'MTD'],
                ['qtd', 'QTD'],
                ['fy', 'This FY'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" className={preset === id ? 'on' : ''} onClick={() => choosePreset(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="period-views">
            {(
              [
                ['weekly', 'Weekly'],
                ['monthly', 'Monthly'],
                ['year', 'Year'],
                ['custom', 'Custom'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" className={view === id ? 'on' : ''} onClick={() => setView(id)}>
                {label}
              </button>
            ))}
          </div>

          {view === 'custom' ? (
            <div className="period-custom">
              <label className="period-field">
                <span>From</span>
                <input type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} />
              </label>
              <label className="period-field">
                <span>To</span>
                <input type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} />
              </label>
              {customError ? <p className="period-error">{customError}</p> : null}
              <button type="button" className="period-apply" onClick={applyCustom}>
                Apply custom range
              </button>
            </div>
          ) : (
            <div className="period-list">
              {view === 'year' ? <p className="period-note">Indian financial year · 1 April → 31 March next year</p> : null}
              {list.map((item) => {
                const selected = value.from === item.from && value.to === item.to;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={selected ? 'period-choice on' : 'period-choice'}
                    onClick={() => onChange({ from: item.from, to: item.to, label: item.label })}
                  >
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.subtitle}</small>
                      {item.current ? (
                        <em>{view === 'year' ? 'Current financial year' : view === 'monthly' ? 'Current month' : 'Current week'}</em>
                      ) : null}
                    </span>
                    {selected ? <span className="period-tick">✓</span> : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function activePreset(value: PeriodValue, today: string, now: Date): Preset | '' {
  if (!value.from || !value.to || value.to !== today) return '';
  if (value.from === today) return 'today';
  if (value.from === iso(now.getFullYear(), now.getMonth(), 1)) return 'mtd';
  if (value.from === currentQuarter(now).from) return 'qtd';
  if (value.from === iso(currentFyStartYear(now), 3, 1)) return 'fy';
  return '';
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}
