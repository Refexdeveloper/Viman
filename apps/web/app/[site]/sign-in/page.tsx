'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Logo } from '../../../components/brand';
import { SignInForm } from '../../../components/sign-in-form';
import { api } from '../../../lib/api';

type Site = { id: string; code: string; name: string };

/** Sign-in for one location, for example /towers/sign-in or /bazullah/sign-in. */
export default function LocationSignInPage() {
  const params = useParams<{ site: string }>();
  const slug = String(params.site ?? '').toLowerCase();
  const [site, setSite] = useState<Site | null | undefined>(undefined);

  useEffect(() => {
    api<{ locations: Site[] }>('/public/locations')
      .then((data) => setSite(data.locations.find((item) => item.code.toLowerCase() === slug) ?? null))
      .catch(() => setSite(null));
  }, [slug]);

  if (site === undefined) return <p className="canvas">Loading…</p>;
  if (site === null) {
    return (
      <main className="sign-in">
        <div className="sign-in-panel">
          <Logo className="brand-logo-lg" />
          <h1>Location not found</h1>
          <p className="lede">There is no sign-in page for this location.</p>
          <a className="linkish" href="/sign-in">
            Staff sign-in
          </a>
        </div>
      </main>
    );
  }
  return <SignInForm locationCode={site.code} locationName={site.name} />;
}
