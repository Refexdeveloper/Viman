'use client';

/** Mandatory privacy consent shown before a visitor registration can be saved. */
export function PrivacyConsent({
  checked,
  error,
  onChange,
}: {
  checked: boolean;
  error?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <section className="consent-box">
      <h2 className="consent-title">Privacy Notice & Consent</h2>
      <p className="consent-copy">
        I agree to the collection and processing of my personal information, including my name, mobile number, email
        address and photograph, for visitor registration, identification, communication and premises security purposes,
        as described in the Privacy Notice & Terms and Conditions.
      </p>
      <p className="consent-copy">
        Please read the complete{' '}
        <a className="linkish" href="/privacy" target="_blank" rel="noreferrer">
          Privacy Notice
        </a>{' '}
        before providing consent.
      </p>
      <label className="check">
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span>I have read and agree to the Privacy Notice & Terms and Conditions.</span>
      </label>
      {error ? <p className="field-error">{error}</p> : null}
    </section>
  );
}
