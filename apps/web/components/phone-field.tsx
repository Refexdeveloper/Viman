'use client';

import { composeMobile, DEFAULT_DIAL, DIAL_COUNTRIES, splitPhone } from '../lib/phone';

/**
 * Country dial select + national number. Value is canonical:
 * India → 10 digits; other countries → +{dial}{national}.
 */
export function PhoneField({
  label = 'Mobile number',
  value,
  onChange,
  error,
  autoComplete,
  required = false,
}: {
  label?: string;
  value: string | null | undefined;
  onChange: (value: string) => void;
  error?: string;
  autoComplete?: string;
  required?: boolean;
}) {
  const { dial, national } = splitPhone(value ?? '');
  const country = DIAL_COUNTRIES.find((row) => row.dial === dial) ?? DIAL_COUNTRIES[0];

  function setDial(nextDial: string) {
    const nextCountry = DIAL_COUNTRIES.find((row) => row.dial === nextDial) ?? DIAL_COUNTRIES[0];
    const trimmed = national.slice(0, nextCountry.maxLen);
    onChange(
      composeMobile(nextDial, trimmed) ||
        (nextDial === DEFAULT_DIAL ? trimmed : trimmed ? `+${nextDial}${trimmed}` : ''),
    );
  }

  function setNational(next: string) {
    const cleaned = next.replace(/\D/g, '');
    onChange(composeMobile(dial, cleaned) || (dial === DEFAULT_DIAL ? cleaned : cleaned ? `+${dial}${cleaned}` : ''));
  }

  return (
    <label className="field">
      <span>
        {label}
        {required ? <em className="req"> *</em> : null}
      </span>
      <div className="phone-row">
        <select
          className="phone-dial-select"
          value={dial || DEFAULT_DIAL}
          aria-label="Country code"
          onChange={(event) => setDial(event.target.value)}
        >
          {DIAL_COUNTRIES.map((row) => (
            <option key={row.code} value={row.dial}>
              {row.label}
            </option>
          ))}
        </select>
        <input
          className="phone-number"
          value={national ?? ''}
          inputMode="numeric"
          autoComplete={autoComplete}
          maxLength={country.maxLen}
          placeholder={`${country.minLen}${country.minLen === country.maxLen ? '' : `–${country.maxLen}`} digit mobile`}
          onChange={(event) => setNational(event.target.value)}
        />
      </div>
      {error ? <span className="field-error">{error}</span> : null}
    </label>
  );
}
