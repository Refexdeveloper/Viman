'use client';

import { isValidMobile, normalizeMobile } from '../lib/phone';
import { PhoneField } from './phone-field';
import { PhotoCapture } from './photo-capture';
import { SignaturePad } from './signature-pad';

/** Most people in one group, including the person who registers. */
export const MAX_GROUP_SIZE = 20;

export type MemberDraft = {
  name: string;
  mobile: string;
  email: string;
  photo: string;
  photoLatitude: number | null;
  photoLongitude: number | null;
  faceMatchConsent: boolean;
  signature: string;
};

export function emptyMember(): MemberDraft {
  return { name: '', mobile: '', email: '', photo: '', photoLatitude: null, photoLongitude: null, faceMatchConsent: false, signature: '' };
}

/** How many people the "Number of visitors" box asks for, kept between 1 and the group limit. */
export function groupSize(value: string) {
  const count = Math.floor(Number(value));
  if (!Number.isFinite(count) || count < 1) return 1;
  return Math.min(count, MAX_GROUP_SIZE);
}

/** Keeps one entry for each person beyond the first. Entries already typed are kept. */
export function resizeMembers(current: MemberDraft[], visitorCount: string): MemberDraft[] {
  const wanted = groupSize(visitorCount) - 1;
  if (current.length === wanted) return current;
  if (current.length > wanted) return current.slice(0, wanted);
  return [...current, ...Array.from({ length: wanted - current.length }, emptyMember)];
}

/** Field errors keyed `member-<index>-<field>`, plus a `members` message for the group as a whole. */
export function validateMembers(members: MemberDraft[], leadMobile: string): Record<string, string> {
  const errors: Record<string, string> = {};
  const seen = new Set<string>();
  const lead = normalizeMobile(leadMobile);
  if (lead) seen.add(lead);
  members.forEach((member, index) => {
    if (!member.name.trim()) errors[`member-${index}-name`] = 'Enter the name.';
    const mobile = normalizeMobile(member.mobile);
    if (!isValidMobile(member.mobile)) {
      errors[`member-${index}-mobile`] = 'Enter a valid mobile number.';
    } else if (seen.has(mobile)) {
      errors[`member-${index}-mobile`] = 'This number is already used in the group.';
    } else {
      seen.add(mobile);
    }
    if (member.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email.trim())) {
      errors[`member-${index}-email`] = 'Enter a valid email.';
    }
    if (!member.signature) errors[`member-${index}-signature`] = 'Sign in the signature box.';
  });
  if (Object.keys(errors).length) errors.members = 'Complete the details of every visitor in the group.';
  return errors;
}

export function membersPayload(members: MemberDraft[]) {
  return members.map((member) => ({
    name: member.name.trim(),
    mobile: member.mobile.trim(),
    ...(member.email.trim() ? { email: member.email.trim() } : {}),
    ...(member.signature ? { signature: member.signature } : {}),
    ...(member.photo
      ? {
          photo: member.photo,
          faceMatchConsent: member.faceMatchConsent === true,
          ...(member.photoLatitude != null && member.photoLongitude != null
            ? { photoLatitude: member.photoLatitude, photoLongitude: member.photoLongitude }
            : {}),
        }
      : {}),
  }));
}

export function AddVisitorButton({ count, onAdd }: { count: number; onAdd: () => void }) {
  const full = count >= MAX_GROUP_SIZE;
  return (
    <button className="add-visitor" type="button" disabled={full} onClick={onAdd}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8" />
        <path d="M3.5 18.5c.7-2.6 2.8-4 5.5-4s4.8 1.4 5.5 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M18 8v6M15 11h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      Add a visitor ({count})
    </button>
  );
}

export function GroupMembers({
  members,
  errors,
  onChange,
  onRemove,
}: {
  members: MemberDraft[];
  errors: Record<string, string>;
  onChange: (next: MemberDraft[]) => void;
  onRemove?: (index: number) => void;
}) {
  if (members.length === 0) return null;

  function update(index: number, patch: Partial<MemberDraft>) {
    onChange(members.map((member, at) => (at === index ? { ...member, ...patch } : member)));
  }

  return (
    <fieldset className="group-members">
      <legend>Other visitors in the group</legend>
      <p className="hint">
        Each person gets their own registration and visitor ID. The visitor above is the group contact.
      </p>
      {errors.members ? <p className="form-error">{errors.members}</p> : null}
      {members.map((member, index) => (
        <div className="group-member" key={index}>
          <div className="group-member-head">
            <h3>Visitor {index + 2}</h3>
            {onRemove ? (
              <button className="linkish" type="button" onClick={() => onRemove(index)}>
                Remove
              </button>
            ) : null}
          </div>
          <label className="field">
            <span>Name</span>
            <input value={member.name} onChange={(event) => update(index, { name: event.target.value })} />
            {errors[`member-${index}-name`] ? (
              <span className="field-error">{errors[`member-${index}-name`]}</span>
            ) : null}
          </label>
          <PhoneField
            value={member.mobile}
            error={errors[`member-${index}-mobile`]}
            onChange={(value) => update(index, { mobile: value })}
          />
          <label className="field">
            <span>Mail ID</span>
            <input
              type="email"
              value={member.email}
              onChange={(event) => update(index, { email: event.target.value })}
            />
            {errors[`member-${index}-email`] ? (
              <span className="field-error">{errors[`member-${index}-email`]}</span>
            ) : null}
          </label>
          <SignaturePad
            label="Digital signature"
            required
            error={errors[`member-${index}-signature`]}
            onChange={(signature) => update(index, { signature })}
          />
          <PhotoCapture
            label="Photograph (optional)"
            hint="Add a photograph to print it on this visitor's ID. Location is captured with the photo."
            value={member.photo}
            geo={
              member.photoLatitude != null && member.photoLongitude != null
                ? { latitude: member.photoLatitude, longitude: member.photoLongitude }
                : null
            }
            onChange={(photo, geo) =>
              update(index, {
                photo,
                photoLatitude: geo?.latitude ?? null,
                photoLongitude: geo?.longitude ?? null,
                ...(photo ? {} : { faceMatchConsent: false }),
              })
            }
          />
          {member.photo ? (
            <label className="check">
              <input
                type="checkbox"
                checked={member.faceMatchConsent}
                onChange={(event) => update(index, { faceMatchConsent: event.target.checked })}
              />
              <span>This person agrees to optional face matching for this photograph.</span>
            </label>
          ) : null}
        </div>
      ))}
    </fieldset>
  );
}
