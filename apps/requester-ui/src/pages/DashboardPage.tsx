import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { loadPrs, type PrRecord, type PrStatus } from '../store'

type Filter = 'all' | PrStatus

const cards: { title: string; filter: Filter; icon: string; idle: string; live?: string }[] = [
  { title: 'My requests', filter: 'all', icon: 'ri-file-list-3-line', idle: 'No requests yet' },
  { title: 'Pending approval', filter: 'pending_approval', icon: 'ri-time-line', idle: 'Nothing in approval', live: 'Awaiting approval' },
  { title: 'Approved', filter: 'approved', icon: 'ri-checkbox-circle-line', idle: 'No approvals yet' },
  { title: 'Rejected', filter: 'rejected', icon: 'ri-close-circle-line', idle: 'No rejected requests' },
  { title: 'Drafts', filter: 'draft', icon: 'ri-draft-line', idle: 'No drafts' },
]

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function periodRange(key: string) {
  const now = new Date()
  const start = new Date(now)
  if (key === 'today') {
    return { from: now, to: now, label: 'Today' }
  }
  if (key === 'quarter') {
    const q = Math.floor(now.getMonth() / 3)
    start.setMonth(q * 3, 1)
    return { from: start, to: now, label: `Q${q + 1} ${now.getFullYear()}` }
  }
  if (key === 'fy') {
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
    start.setFullYear(fyStartYear, 3, 1)
    return { from: start, to: now, label: `FY ${fyStartYear}–${String(fyStartYear + 1).slice(2)}` }
  }
  start.setDate(1)
  return {
    from: start,
    to: now,
    label: now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
  }
}

function inRange(iso: string, from: Date, to: Date) {
  const day = iso.slice(0, 10)
  const a = from.toISOString().slice(0, 10)
  const b = to.toISOString().slice(0, 10)
  return day >= a && day <= b
}

export default function DashboardPage() {
  const [rows, setRows] = useState<PrRecord[]>(() => loadPrs())
  const [period, setPeriod] = useState('month')
  const [filter, setFilter] = useState<Filter>('all')
  const range = periodRange(period)

  useEffect(() => {
    const refresh = () => setRows(loadPrs())
    window.addEventListener('requester-prs', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('requester-prs', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  const visible = useMemo(
    () => rows.filter((row) => inRange(row.createdAt, range.from, range.to)),
    [rows, range.from, range.to],
  )
  const shown = filter === 'all' ? visible : visible.filter((row) => row.status === filter)

  return (
    <div className="tasks-fx min-h-full font-sans text-[#0F172A]">
      <section className="tfx-hero tfx-hero--plain">
        <div className="tfx-bubbles" aria-hidden="true">
          <i /><i /><i /><i /><i /><i /><i />
        </div>
        <div className="tfx-hero-content">
          <div className="tfx-hi">
            {greeting()}, <span className="tfx-wave">👋</span>
          </div>
          <h1>
            <span className="tfx-shimmer">Requester</span>
          </h1>
          <p>
            Here&apos;s what&apos;s happening with your purchase requests today
            <span className="tfx-role-inline"> · Requester</span>
          </p>
        </div>
        <div className="tfx-period">
          <p className="tfx-period-lbl">Period</p>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="h-9 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-2 text-sm font-medium text-slate-800 outline-none"
            aria-label="Period"
          >
            <option value="today">Today</option>
            <option value="month">{period === 'month' ? range.label : 'This month'}</option>
            <option value="quarter">This quarter</option>
            <option value="fy">This FY</option>
          </select>
        </div>
      </section>

      <section className="tfx-kpis mb-4">
        <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {cards.map((card, index) => {
            const value = card.filter === 'all' ? visible.length : visible.filter((row) => row.status === card.filter).length
            return (
              <button
                key={card.filter}
                type="button"
                className={`tfx-kpi ${card.filter === 'all' ? '' : card.filter} ${filter === card.filter ? 'selected' : ''}`}
                style={{ ['--i' as string]: index }}
                onClick={() => setFilter(card.filter)}
              >
                <span className="tfx-kpi-shine" />
                <div className="tfx-kpi-head">
                  <div className="tfx-kpi-icon">
                    <i className={card.icon} />
                  </div>
                  <div className="tfx-kpi-title">
                    <h3>{card.title}</h3>
                    <span>{value && card.live ? card.live : value ? 'In this period' : card.idle}</span>
                  </div>
                </div>
                <div className="tfx-kpi-body">
                  <div className="tfx-kpi-num">{value}</div>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <div className="px-2 pb-4 sm:px-3 lg:px-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row">
          <Link to="/requester/create-pr" className="tfx-btn primary">
            <i className="ri-add-line text-lg" />
            <span>Create New PR</span>
          </Link>
          <Link to="/requester/track-pr" className="tfx-btn secondary">
            <i className="ri-search-eye-line text-lg" />
            <span>Track My PRs &amp; SLA</span>
          </Link>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white bg-white shadow-[0_10px_28px_-18px_rgba(13,95,110,0.35)]">
          <div className="border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Purchase requests</h2>
          </div>
          {shown.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">No requests in this view.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {shown.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{row.title}</p>
                    <p className="text-xs text-slate-500">{row.department || 'No department'} · {row.purchaseLabel}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold capitalize text-slate-600">
                    {row.status.replace('_', ' ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
