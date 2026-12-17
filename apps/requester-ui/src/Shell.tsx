import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'

const links = [
  { to: '/requester/dashboard', label: 'Dashboard', icon: 'ri-dashboard-line' },
  { to: '/requester/create-pr', label: 'Create PR', icon: 'ri-add-circle-line' },
  { to: '/requester/rfq-entry', label: 'RFQ Entry', icon: 'ri-file-edit-line' },
  { to: '/requester/track-pr', label: 'Track PR', icon: 'ri-route-line' },
]

export default function Shell() {
  const [open, setOpen] = useState(false)

  return (
    <div className="flex h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#F3F6FB]">
      {open ? (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-[100dvh] w-64 flex-col bg-[linear-gradient(180deg,#0e5b69_0%,#0b5361_55%,#0a4c59_100%)] text-white transition-transform lg:relative lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
          <img src="/refexone-logo.png" alt="refex one" className="h-8 w-auto max-w-[148px] object-contain object-left" />
          <button type="button" className="rounded-lg p-2 text-white/80 lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation">
            <i className="ri-close-line text-xl" />
          </button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {links.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                  isActive ? 'bg-white text-[#0f6b7a]' : 'text-[#e9f5f7] hover:bg-white/10'
                }`
              }
            >
              <i className={`${item.icon} text-lg`} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#4cc3c8] bg-[#0c5866] text-sm font-semibold">
              R
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">Requester</p>
              <p className="truncate text-xs text-white/70">Purchase requests</p>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-gray-200 border-t-[3px] border-t-[#f5c9a8] bg-[#f7f7f8] px-3 sm:h-16 sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button type="button" className="rounded-lg p-2 text-gray-600 lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation">
              <i className="ri-menu-line text-xl" />
            </button>
            <img src="/refexone-logo.png" alt="refex one" className="hidden h-8 w-auto max-w-[168px] object-contain object-left sm:block" />
            <div className="relative hidden min-w-0 max-w-xl flex-1 sm:block">
              <i className="ri-search-line absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                placeholder="What are you looking for today?"
                className="h-10 w-full rounded-full border border-gray-200 bg-white pl-10 pr-4 text-sm text-gray-800 shadow-sm outline-none focus:border-sky-300 focus:ring-2 focus:ring-sky-200"
              />
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E3F2FD] text-[#1565C0]">R</span>
            <span className="hidden sm:inline">Requester</span>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#F3F6FB]">
          <div className="min-h-full w-full p-3 pb-10 sm:p-4 lg:p-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
