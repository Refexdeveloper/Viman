'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState } from 'react';
import { ApiError, api } from '../lib/api';
import { Logo } from './brand';

export type LocationOption = { id: string; code: string; name: string };

export type StaffMe = {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    permissions: string[];
    /** The site this person works at. null means every location. */
    location: LocationOption | null;
  };
  /** The sites this person can work with. */
  locations: LocationOption[];
  locationName: string;
};

const StaffContext = createContext<StaffMe | null>(null);

export function useStaff() {
  const value = useContext(StaffContext);
  if (!value) throw new Error('Staff context missing');
  return value;
}

function roleNames(me: StaffMe) {
  return me.user.role.split(',').map((part) => part.trim());
}

/** A visitor-desk login only registers visits. It does not get the staff menu. */
export function isVisitorDesk(me: StaffMe) {
  return roleNames(me).includes('Visitor');
}

/** Reception prints cards and checks visitors in and out. They do not register. */
export function isReception(me: StaffMe) {
  const names = roleNames(me);
  return names.includes('Reception') && !names.includes('Super Administrator');
}

/** Only a super administrator picks a location. Everyone else stays on the site mapped to their account or role. */
export function canChooseLocation(me: StaffMe) {
  return roleNames(me).includes('Super Administrator');
}

export function StaffFrame({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<StaffMe | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<StaffMe>('/auth/me')
      .then(setMe)
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/sign-in');
          return;
        }
        setError('The desk could not be loaded.');
      });
  }, [router]);

  if (error) return <p className="canvas">{error}</p>;
  if (!me) return <p className="canvas">Loading…</p>;

  return (
    <StaffContext.Provider value={me}>
      <Shell me={me}>{children}</Shell>
    </StaffContext.Provider>
  );
}

function Shell({ me, children }: { me: StaffMe; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const visitorDesk = isVisitorDesk(me);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (visitorDesk && !pathname.startsWith('/visitors')) router.replace('/visitors');
  }, [visitorDesk, pathname, router]);

  const items: { label: string; href?: string }[] = [{ label: 'Dashboard', href: '/dashboard' }];
  if (me.user.permissions.includes('visitors.view') || me.user.permissions.includes('visitors.create')) {
    items.push({ label: 'Visitors', href: '/visitors' });
  } else {
    items.push({ label: 'Visitors' });
  }
  if (me.user.permissions.includes('visitors.create')) items.push({ label: 'Registration QR', href: '/qr' });
  if (me.user.permissions.includes('visitors.checkin')) items.push({ label: 'On site', href: '/on-site' });
  else items.push({ label: 'On site' });
  if (me.user.permissions.includes('employees.view')) items.push({ label: 'Employees', href: '/employees' });
  if (me.user.permissions.includes('reports.view')) items.push({ label: 'Reports', href: '/reports' });
  else items.push({ label: 'Reports' });
  if (me.user.permissions.includes('purposes.view')) items.push({ label: 'Purposes', href: '/purposes' });
  if (me.user.permissions.includes('users.view')) items.push({ label: 'Users', href: '/users' });
  if (me.user.permissions.includes('roles.view')) items.push({ label: 'Roles', href: '/roles' });
  if (me.user.permissions.includes('settings.view')) items.push({ label: 'Settings', href: '/settings' });

  async function signOut() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      // The cookie is cleared when the request succeeds. A failed request stays on the page.
      return;
    }
    // Someone who belongs to a location goes back to that location's sign-in page.
    router.replace(me.user.location ? `/${me.user.location.code.toLowerCase()}/sign-in` : '/sign-in');
  }

  return (
    <div className={visitorDesk ? 'shell shell-kiosk' : 'shell'}>
      {visitorDesk ? null : menuOpen ? (
        <button className="drawer-backdrop" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
      ) : null}
      {visitorDesk ? null : (
      <aside className={menuOpen ? 'rail open' : 'rail'}>
        <nav>
          {items.map((item) =>
            item.href ? (
              <Link
                key={item.label}
                href={item.href}
                className={pathname === item.href ? 'nav-item active' : 'nav-item'}
                title={item.label}
                onClick={() => setMenuOpen(false)}
              >
                <NavIcon name={item.label} />
                <span className="nav-label">{item.label}</span>
              </Link>
            ) : (
              <span key={item.label} className="nav-item disabled" title="Not in this release">
                <NavIcon name={item.label} />
                <span className="nav-label">{item.label}</span>
              </span>
            ),
          )}
        </nav>
        <div className="rail-foot">
          <span className="rail-user" title={me.user.name}>
            {me.user.name.trim().charAt(0).toUpperCase() || 'V'}
          </span>
          <span className="rail-name">{me.user.name}</span>
          <button className="rail-out" type="button" title="Sign out" onClick={signOut}>
            <NavIcon name="Sign out" />
          </button>
        </div>
      </aside>
      )}
      <div className="main">
        <header className="topbar">
          {visitorDesk ? null : (
          <button className="menu-btn btn btn-secondary" type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            Menu
          </button>
          )}
          <div className="topbar-title">
            <Logo />
          </div>
          <div className="topbar-user">
            {visitorDesk ? null : (
              <span className="who">
                <strong>{me.user.name}</strong>
              </span>
            )}
            <button className="btn btn-secondary" type="button" onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>
        <div className="canvas">{children}</div>
      </div>
    </div>
  );
}

function NavIcon({ name }: { name: string }) {
  const common = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true as const };
  if (name === 'Dashboard') {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
        <rect x="13" y="3" width="8" height="5" rx="2" stroke="currentColor" strokeWidth="1.8" />
        <rect x="13" y="10" width="8" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
        <rect x="3" y="13" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  if (name === 'Visitors' || name === 'Registration QR') {
    return (
      <svg {...common}>
        <circle cx="12" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8" />
        <path d="M5 19c.8-3 3.2-4.5 7-4.5s6.2 1.5 7 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === 'On site') {
    return (
      <svg {...common}>
        <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  if (name === 'Employees') {
    return (
      <svg {...common}>
        <rect x="4" y="7" width="16" height="12" rx="2" stroke="currentColor" strokeWidth="1.8" />
        <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  if (name === 'Reports') {
    return (
      <svg {...common}>
        <path d="M5 19V10M12 19V5M19 19v-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === 'Purposes') {
    return (
      <svg {...common}>
        <path d="M8 7h8M8 12h8M8 17h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <rect x="4" y="3.5" width="16" height="17" rx="2" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  if (name === 'Users') {
    return (
      <svg {...common}>
        <circle cx="9" cy="8" r="2.6" stroke="currentColor" strokeWidth="1.8" />
        <path d="M4.2 17.5c.6-2.3 2.3-3.5 4.8-3.5s4.2 1.2 4.8 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="16.2" cy="9" r="2" stroke="currentColor" strokeWidth="1.8" />
        <path d="M15 14.2c1.8.2 3.2 1.1 3.8 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === 'Roles') {
    return (
      <svg {...common}>
        <path d="M12 3.5 19 6.2v5.6c0 4-2.7 6.8-7 8.7-4.3-1.9-7-4.7-7-8.7V6.2L12 3.5z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M9 12.2 11 14.2 15.2 10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === 'Sign out') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M10 7V5a2 2 0 0 1 2-2h7v18h-7a2 2 0 0 1-2-2v-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M4 12h10M11 9l3 3-3 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === 'Settings') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
        <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}
