'use client';

export type PassPreview = {
  registrationId: string;
  registrationNo: string;
  name: string;
  company: string;
  hostName: string;
  purpose: string;
  visitDate: string;
  validUntil: string;
  locationName: string;
  qrDataUrl: string;
};

export function PassSheet({
  pass,
  onClose,
  photoSrc,
}: {
  pass: PassPreview;
  onClose: () => void;
  photoSrc?: string;
}) {
  return (
    <section className="pass-sheet">
      <article className="pass-card">
        <img className="pass-logo" src="/company-logo.svg" alt="Company logo" />
        <p className="pass-location">{pass.locationName}</p>
        {photoSrc ? <img className="pass-photo" src={photoSrc} alt="" /> : null}
        <h2>{pass.name}</h2>
        <p>{pass.company}</p>
        <dl>
          <div>
            <dt>Registration</dt>
            <dd className="mono">{pass.registrationNo}</dd>
          </div>
          <div>
            <dt>Host</dt>
            <dd>{pass.hostName}</dd>
          </div>
          <div>
            <dt>Purpose</dt>
            <dd>{pass.purpose}</dd>
          </div>
          <div>
            <dt>Visit date</dt>
            <dd>{formatDay(pass.visitDate)}</dd>
          </div>
          <div>
            <dt>Valid until</dt>
            <dd>{formatInstant(pass.validUntil)}</dd>
          </div>
        </dl>
        <img className="pass-qr" src={pass.qrDataUrl} alt="" />
      </article>
      <div className="no-print actions">
        <button className="btn btn-primary" type="button" onClick={() => window.print()}>
          Print visitor ID
        </button>
        <button className="btn btn-secondary" type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </section>
  );
}

function formatDay(value: string) {
  const [year, month, date] = value.split('-').map(Number);
  if (!year || !month || !date) return value;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(year, month - 1, date),
  );
}

function formatInstant(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
