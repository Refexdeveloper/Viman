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

  const pageName = visitorDesk
    ? 'Registration'
    : (items.find((item) => item.href && pathname.startsWith(item.href))?.label ?? 'Viman');

  return (
    <div className={visitorDesk ? 'shell shell-kiosk' : 'shell'}>
      {visitorDesk ? null : menuOpen ? (
        <button className="drawer-backdrop" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
      ) : null}
      {visitorDesk ? null : (
      <aside className={menuOpen ? 'rail open' : 'rail'}>
        <div className="rail-brand">
          <Logo />
          <span className="rail-product">Viman visitor desk</span>
        </div>
        <nav>
          {items.map((item) =>
            item.href ? (
              <Link
                key={item.label}
                href={item.href}
                className={pathname === item.href ? 'nav-item active' : 'nav-item'}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </Link>
            ) : (
              <span key={item.label} className="nav-item disabled" title="Not in this release">
                {item.label}
              </span>
            ),
          )}
        </nav>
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
            <span className="crumb">Viman</span>
            <strong>{pageName}</strong>
          </div>
          <div className="topbar-user">
            <span className="location-badge" title="Location">
              {me.locationName}
            </span>
            <span className="who">
              <strong>{me.user.name}</strong>
              <span className="muted">{me.user.role}</span>
            </span>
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
