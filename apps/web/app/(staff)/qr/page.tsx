'use client';

import { useEffect, useState } from 'react';
import { LocationFilter, locationQuery, useScopedLocation } from '../../../components/location';
import { canChooseLocation, useStaff } from '../../../components/staff';
import { api } from '../../../lib/api';

type Invite = { url: string; qrDataUrl: string; locationName?: string };

export default function RegistrationQrPage() {
  const me = useStaff();
  const canCreate = me.user.permissions.includes('visitors.create');
  const [picked, setPicked] = useState('');
  const locationId = useScopedLocation(picked);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!canCreate || !locationId) {
      setInvite(null);
      return;
    }
    let cancelled = false;
    setError('');
    api<Invite>(
      `/visitor-registrations/phone-invite?origin=${encodeURIComponent(window.location.origin)}&${locationQuery(locationId)}`,
    )
      .then((next) => {
        if (!cancelled) setInvite(next);
      })
      .catch(() => {
        if (!cancelled) {
          setInvite(null);
          setError('The registration link is not configured.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [canCreate, locationId]);

  if (!canCreate) return <p>You do not have access to this page.</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Scan for registration</h1>
        </div>
      </div>
      {canChooseLocation(me) ? <LocationFilter value={picked} onChange={setPicked} required /> : null}
      {error ? <p className="form-error">{error}</p> : null}
      {invite?.qrDataUrl ? (
        <section className="panel panel-pad">
          {invite.locationName ? <h2>{invite.locationName}</h2> : null}
          <img src={invite.qrDataUrl} alt="Registration QR" width={220} height={220} />
          {invite.url ? <p className="mono">{invite.url}</p> : null}
        </section>
      ) : null}
    </>
  );
}
