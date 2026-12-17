import { useMemo, useState } from 'react'
import { loadPrs } from '../store'

const statuses = ['all', 'draft', 'pending_approval', 'approved', 'returned', 'rejected'] as const

export default function TrackPrPage() {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<(typeof statuses)[number]>('all')
  const [requestType, setRequestType] = useState('all')
  const rows = loadPrs()
  const shown = useMemo(
    () =>
      rows.filter((row) => {
        const blob = `${row.title} ${row.department} ${row.entity}`.toLowerCase()
        if (query.trim() && !blob.includes(query.trim().toLowerCase())) return false
        if (status !== 'all' && row.status !== status) return false
        if (requestType !== 'all' && row.requestType !== requestType) return false
        return true
      }),
    [rows, query, status, requestType],
  )

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-[#2C3E50]">Track My PRs</h1>
        <p className="mt-1 text-sm text-slate-500">Search and filter purchase requests raised from this requester desk.</p>
      </div>
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-white bg-white p-4 shadow-[0_10px_28px_-18px_rgba(13,95,110,0.35)] md:grid-cols-3">
        <label className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#0f172a]">
          Search
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Title, entity, or department"
            className="mt-1.5 h-11 w-full rounded-2xl border border-[#e7f1f4] px-3.5 text-sm font-medium normal-case tracking-normal outline-none"
          />
        </label>
        <label className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#0f172a]">
          Status
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as (typeof statuses)[number])}
            className="mt-1.5 h-11 w-full rounded-2xl border border-[#e7f1f4] px-3.5 text-sm font-medium normal-case tracking-normal"
          >
            {statuses.map((item) => (
              <option key={item} value={item}>
                {item === 'all' ? 'All' : item.replace('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#0f172a]">
          Request type
          <select
            value={requestType}
            onChange={(e) => setRequestType(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-2xl border border-[#e7f1f4] px-3.5 text-sm font-medium normal-case tracking-normal"
          >
            {['all', 'Capex', 'Opex', 'Service'].map((item) => (
              <option key={item} value={item}>
                {item === 'all' ? 'All' : item}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="overflow-hidden rounded-2xl border border-white bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#F8FAFC] text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Required</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  No purchase requests in this view.
                </td>
              </tr>
            ) : (
              shown.map((row) => (
                <tr key={row.id} className="border-t border-slate-100">
                  <td className="px-4 py-3 font-semibold text-slate-800">{row.title}</td>
                  <td className="px-4 py-3">{row.department}</td>
                  <td className="px-4 py-3">{row.requestType}</td>
                  <td className="px-4 py-3 capitalize">{row.status.replace('_', ' ')}</td>
                  <td className="px-4 py-3">{row.requiredDate}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
