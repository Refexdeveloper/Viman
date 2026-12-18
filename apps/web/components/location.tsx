'use client';

import { canChooseLocation, LocationOption, useStaff } from './staff';

/**
 * Location control for staff pages.
 * A super administrator can choose a site. Reception and visitor accounts stay on the
 * location stored on the account, or on the Towers / Bazullah role mapped to them.
 */
export function LocationFilter({
  value,
  onChange,
  allLabel = 'All locations',
  required = false,
  plain = false,
}: {
  value: string;
  onChange: (locationId: string) => void;
  allLabel?: string;
  /** When true there is no "all" choice, so a site must be picked. */
  required?: boolean;
  /** Render only the control, for a parent that supplies the label and chrome. */
  plain?: boolean;
}) {
  const me = useStaff();
  if (!canChooseLocation(me) || me.user.location) {
    const fixed = <p className="location-fixed">{me.user.location?.name ?? me.locationName}</p>;
    if (plain) return fixed;
    return (
      <div className="field">
        <span>Location</span>
        {fixed}
      </div>
    );
  }
  const select = (
    <select
      aria-label={plain ? 'Location' : undefined}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{required ? 'Choose a location' : allLabel}</option>
      {me.locations.map((location) => (
        <option key={location.id} value={location.id}>
          {location.name}
        </option>
      ))}
    </select>
  );
  if (plain) return select;
  return (
    <label className="field">
      <span>Location</span>
      {select}
    </label>
  );
}

/** The location id to send to the API: the person's own site, or the one they picked. */
export function useScopedLocation(picked: string) {
  const me = useStaff();
  return me.user.location?.id ?? picked;
}

export function locationQuery(locationId: string) {
  return locationId ? `locationId=${encodeURIComponent(locationId)}` : '';
}

export type { LocationOption };
