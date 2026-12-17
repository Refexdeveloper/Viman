import { Logo } from '../../components/brand';

export default function PrivacyPage() {
  return (
    <main className="phone-page">
      <Logo />
      <h1>Privacy Notice & Terms and Conditions</h1>
      <p className="lede">Visitor registration for Refex One premises.</p>

      <section className="consent-box">
        <h2 className="consent-title">What we collect</h2>
        <p className="consent-copy">
          When you register a visit, Viman collects your name, mobile number, email address, company, photograph, visit
          date and time, purpose of visit, host details, and the location you are visiting.
        </p>
      </section>

      <section className="consent-box">
        <h2 className="consent-title">Why we collect it</h2>
        <p className="consent-copy">
          This information is used for visitor registration, identification at the premises, communication with you and
          your host, and premises security. A visitor pass and check-in record are created from these details.
        </p>
      </section>

      <section className="consent-box">
        <h2 className="consent-title">How it is used and shared</h2>
        <p className="consent-copy">
          Your details are shown to authorised reception and security staff at the location you visit, and may be
          emailed to your host and the Front Desk. A one-time SMS may be sent to verify your mobile number. Visitor
          photographs are stored for identification on the visit.
        </p>
      </section>

      <section className="consent-box">
        <h2 className="consent-title">Face matching</h2>
        <p className="consent-copy">
          Face matching is optional and separate from the consent above. If you agree, Viman computes a numeric
          description of your visitor photograph and stores it with that registration. It is used only to suggest a
          returning visitor to reception at the same location within the retention period (90 days, unless the site sets
          a shorter period). Staff confirm the suggestion. A weak match is never used to check you in, and a face match
          never checks you in by itself. The description is encrypted, is not written into activity logs, is not linked
          to Aadhaar, and is not used as a watchlist or shared with law enforcement. When the retention period ends, the
          description is deleted. You can withhold this consent and still register.
        </p>
      </section>

      <section className="consent-box">
        <h2 className="consent-title">Your consent</h2>
        <p className="consent-copy">
          By ticking the consent box on the registration form, you confirm that you have read this notice and agree to
          the collection and processing of your personal information for the purposes above.
        </p>
      </section>

      <p className="hint">
        <a className="linkish" href="/visit">
          Back to visitor entrance
        </a>
      </p>
    </main>
  );
}
