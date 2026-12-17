'use client';

/** Optional, separate from the general privacy consent. Face matching does not run unless this is checked. */
export function FaceConsent({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <section className="consent-box">
      <h2 className="consent-title">Returning visitor face match</h2>
      <p className="consent-copy">
        Optional. If you agree, Viman keeps a numeric description of this photograph so reception can suggest you on a
        later visit at the same location. Staff confirm any suggestion. A weak match is not used to check you in. The
        description is kept for 90 days (or a shorter period the site configures), then deleted. It is not linked to
        Aadhaar, and it is not used as a watchlist or sent to law enforcement.
      </p>
      <label className="check">
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span>I agree to optional face matching for returning visits at this location.</span>
      </label>
    </section>
  );
}
