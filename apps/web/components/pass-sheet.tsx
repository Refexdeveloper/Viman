'use client';

import { formatMobileDisplay } from '../lib/phone';
import { LOGO_SRC } from './brand';

export type PassPreview = {
  registrationId: string;
  registrationNo: string;
  name: string;
  company: string;
  mobile: string;
  /** Work email, or personal email when work email is empty. Printed on the visitor card. */
  email?: string;
  hostName: string;
  departmentName: string;
  purpose: string;
  visitDate: string;
  /** Arrival time, HH:mm. Printed on the card. Hidden on screen. */
  arrivalTime?: string;
  validUntil: string;
  locationName: string;
  qrDataUrl: string;
  /** Photograph taken at registration, as a data URL. Printed on the visitor card. */
  photo?: string;
};

export type PassEntry = { pass: PassPreview; photoSrc?: string; signatureSrc?: string };

/** One visitor ID, or a whole group's IDs printed together. */
export function PassSheet({
  pass,
  onClose,
  photoSrc,
  signatureSrc,
  more = [],
}: {
  pass: PassPreview;
  onClose: () => void;
  photoSrc?: string;
  signatureSrc?: string;
  /** The other people in the group, each with their own ID. */
  more?: PassEntry[];
}) {
  const entries: PassEntry[] = [{ pass, photoSrc, signatureSrc }, ...more];
  return (
    <section className="pass-sheet">
      {entries.map((entry) => (
        <PassCard
          key={entry.pass.registrationId || entry.pass.registrationNo}
          pass={entry.pass}
          photoSrc={entry.photoSrc || entry.pass.photo}
          signatureSrc={entry.signatureSrc}
        />
      ))}
      <div className="no-print actions">
        <button className="btn btn-primary" type="button" onClick={() => window.print()}>
          {entries.length > 1 ? `Print ${entries.length} visitor IDs` : 'Print visitor ID'}
        </button>
        <button className="btn btn-secondary" type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </section>
  );
}

function PassCard({ pass, photoSrc, signatureSrc }: PassEntry) {
  return (
    <article className="pass-card">
      <img className="pass-logo" src={LOGO_SRC} alt="Refex One" />
      <p className="pass-title">VISITOR PASS</p>
      {photoSrc ? <img className="pass-photo" src={photoSrc} alt="" /> : null}
      <h2>{pass.name.toUpperCase()}</h2>
      <p className="pass-id">Visitor ID: {pass.registrationNo}</p>
      <h3 className="pass-section">Visitor Details</h3>
      <dl>
        <div>
          <dt>Company</dt>
          <dd>{pass.company}</dd>
        </div>
        <div>
          <dt>Mobile</dt>
          <dd>{formatMobile(pass.mobile)}</dd>
        </div>
        <div>
          <dt>Purpose</dt>
          <dd>{pass.purpose}</dd>
        </div>
        <div>
          <dt>Host</dt>
          <dd>{pass.hostName}</dd>
        </div>
        <div>
          <dt>Department</dt>
          <dd>{pass.departmentName || '-'}</dd>
        </div>
        <div>
          <dt>Date</dt>
          <dd>{formatDay(pass.visitDate)}</dd>
        </div>
        {pass.arrivalTime ? (
          <div className="pass-time" hidden>
            <dt>Time</dt>
            <dd>{formatTime(pass.arrivalTime)}</dd>
          </div>
        ) : null}
        {signatureSrc ? (
          <div className="pass-signature-row">
            <dt>Signature</dt>
            <dd>
              <img className="pass-signature" src={signatureSrc} alt="" />
            </dd>
          </div>
        ) : null}
      </dl>
      <div className="pass-print" aria-hidden="true">
        <img className="pass-print-logo" src={LOGO_SRC} alt="Refex One" />
        {photoSrc ? <img className="pass-print-photo" src={photoSrc} alt="" /> : null}
        <p className="pass-print-heading">Visitor Details:</p>
        <p>{pass.name}</p>
        <p>{formatMobile(pass.mobile)}</p>
        {pass.email ? <p>{pass.email}</p> : null}
        <p className="pass-print-heading">Host Details:</p>
        <p>Host: {pass.hostName}</p>
        <p>Date: {pass.visitDate}</p>
        {pass.arrivalTime ? <p>Time: {formatTime(pass.arrivalTime)}</p> : null}
        <p>Check Out Token: {pass.registrationNo}</p>
        <p className="pass-print-footer">
          Please Return the Card to the Admin
          <br />
          When Returning
        </p>
      </div>
    </article>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 11-Dec-2026 */
function formatDay(value: string) {
  const [year, month, date] = value.split('-').map(Number);
  if (!year || !month || !date) return value;
  return `${String(date).padStart(2, '0')}-${MONTHS[month - 1]}-${year}`;
}

function formatMobile(value: string) {
  return formatMobileDisplay(value);
}

/** 09:30 */
function formatTime(value: string) {
  const match = value.match(/([01]\d|2[0-3]):[0-5]\d/);
  return match ? match[0] : value;
}
