'use client';

import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { ApiError, api } from '../lib/api';
import {
  AddVisitorButton,
  GroupMembers,
  MemberDraft,
  groupSize,
  membersPayload,
  resizeMembers,
  validateMembers,
} from './group-members';
import { PassEntry, PassPreview } from './pass-sheet';
import { isForeignMobile, isValidMobile, normalizeMobile } from '../lib/phone';
import { MobileVerify } from './mobile-verify';
import { PhoneField } from './phone-field';
import { FaceConsent } from './face-consent';
import { PhotoCapture } from './photo-capture';
import { SignaturePad } from './signature-pad';
import { PrivacyConsent } from './privacy-consent';

export type Purpose = { id: string; name: string; isOther: boolean };
export type SiteOption = { id: string; code: string; name: string };
type Host = { id: string; employeeCode: string; name: string; departmentName: string };

/** What the visitor gets back: their own ID, plus one for each other person in the group. */
export type PassBundle = { pass: PassPreview; photo: string; signature: string; more: PassEntry[] };

type SaveResult = {
  pass: PassPreview | null;
  members: { registration: { id: string }; pass: PassPreview | null }[];
};

export type VisitorDraft = {
  name: string;
  mobile: string;
  email: string;
  personalEmail: string;
  company: string;
  locationId: string;
  purposeId: string;
  customPurpose: string;
  hostEmployeeId: string;
  hostName: string;
  department: string;
  visitorCount: string;
  visitDate: string;
  arrivalTime: string;
  remarks: string;
};

export function emptyDraft(): VisitorDraft {
  return {
    name: '',
    mobile: '',
    email: '',
    personalEmail: '',
    company: '',
    locationId: '',
    purposeId: '',
    customPurpose: '',
    hostEmployeeId: '',
    hostName: '',
    department: '',
    visitorCount: '1',
    visitDate: todayInput(),
    arrivalTime: nowTime(),
    remarks: '',
  };
}

export function VisitorForm({
  heading,
  purposes,
  locations,
  initial,
  storedPhoto = '',
  proof,
  lockLocation = false,
  hideBack = false,
  onBack,
  onPass,
}: {
  heading: string;
  purposes: Purpose[];
  locations: SiteOption[];
  initial?: Partial<VisitorDraft>;
  storedPhoto?: string;
  proof?: string;
  /** The QR already chose the site. The visitor does not pick another one. */
  lockLocation?: boolean;
  hideBack?: boolean;
  onBack: () => void;
  onPass: (bundle: PassBundle) => void;
}) {
  const [form, setForm] = useState<VisitorDraft>({ ...emptyDraft(), ...initial });
  const [members, setMembers] = useState<MemberDraft[]>(() =>
    resizeMembers([], initial?.visitorCount ?? '1'),
  );
  const [photo, setPhoto] = useState('');
  const [signature, setSignature] = useState('');
  const [photoGeo, setPhotoGeo] = useState<{ latitude: number; longitude: number } | null>(null);
  const [keptPhoto, setKeptPhoto] = useState(storedPhoto);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [hosts, setHosts] = useState<Host[]>([]);
  const [hostQuery, setHostQuery] = useState(initial?.hostName ?? '');
  const [hostMenu, setHostMenu] = useState(false);
  const [saving, setSaving] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [faceConsent, setFaceConsent] = useState(false);
  const [mobileProof, setMobileProof] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [verifiedMobile, setVerifiedMobile] = useState('');
  const mobileVerified = !!mobileProof && verifiedMobile === normalizeMobile(form.mobile);
  const selectedPurpose = purposes.find((purpose) => purpose.id === form.purposeId);

  function setField(key: keyof VisitorDraft, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  // The locations load after the form opens. Use the first one when none is chosen and there is only one.
  useEffect(() => {
    if (form.locationId || locations.length !== 1) return;
    setForm((current) => ({ ...current, locationId: locations[0].id }));
  }, [locations, form.locationId]);

  useEffect(() => {
    setMembers((current) => resizeMembers(current, form.visitorCount));
  }, [form.visitorCount]);

  function chooseLocation(locationId: string) {
    setForm((current) => ({
      ...current,
      locationId,
      // A host belongs to one location, so the host has to be chosen again.
      hostEmployeeId: '',
      hostName: '',
      department: '',
    }));
    setHostQuery('');
    setHosts([]);
    setFieldErrors((current) => ({ ...current, locationId: '', host: '' }));
  }

  useEffect(() => {
    const query = hostQuery.trim();
    if (!form.locationId || query.length < 1 || (form.hostEmployeeId && query === form.hostName)) {
      setHosts([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api<{ hosts: Host[] }>(
        `/public/hosts?q=${encodeURIComponent(query)}&locationId=${encodeURIComponent(form.locationId)}`,
      )
        .then((data) => {
          if (cancelled) return;
          setHosts(data.hosts);
          setFieldErrors((current) => ({
            ...current,
            host: query.length >= 2 && data.hosts.length === 0 ? 'No active host matches at this location.' : '',
          }));
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setFormError(err instanceof ApiError ? err.message : 'Something went wrong.');
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hostQuery, form.hostEmployeeId, form.hostName, form.locationId]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = 'Enter the visitor name.';
    if (!isValidMobile(form.mobile)) next.mobile = 'Enter a valid mobile number.';
    else if (!mobileVerified) next.mobile = 'Verify the code before saving.';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      next.email = 'Enter a valid mail id.';
    }
    if (!form.company.trim()) next.company = 'Enter the company.';
    if (!form.locationId) next.locationId = 'Choose a location.';
    if (!form.purposeId) next.purposeId = 'Choose a purpose.';
    if (selectedPurpose?.isOther && form.customPurpose.trim().length < 2) next.customPurpose = 'Enter the purpose.';
    if (!form.hostEmployeeId) next.host = 'Choose a host.';
    if (!form.visitDate) next.visitDate = 'Enter the visit date.';
    if (!form.arrivalTime) next.arrivalTime = 'Enter the arrival time.';
    if (!form.visitorCount || Number(form.visitorCount) < 1) next.visitorCount = 'Enter the number of visitors.';
    if (!photo && !keptPhoto) next.photo = 'Take a photograph.';
    if (photo && photoGeo == null) {
      next.photo = 'Allow location so latitude and longitude can be stored with the photograph.';
    }
    if (!signature) next.signature = 'Sign in the signature box.';
    if (!privacyConsent) next.privacyConsent = 'Agree to the Privacy Notice & Terms and Conditions.';
    Object.assign(next, validateMembers(members, form.mobile));
    setFieldErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const count = groupSize(form.visitorCount);
      const result = await api<SaveResult>('/public/registrations', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          email: form.email.trim(),
          personalEmail: '',
          company: form.company.trim(),
          locationId: form.locationId,
          purposeId: form.purposeId,
          customPurpose: form.customPurpose.trim(),
          hostEmployeeId: form.hostEmployeeId,
          visitorCount: count,
          members: membersPayload(members),
          visitDate: form.visitDate,
          arrivalTime: form.arrivalTime,
          remarks: form.remarks.trim(),
          privacyConsent: true,
          faceMatchConsent: faceConsent,
          ...(signature ? { signature } : {}),
          ...(photo && photoGeo
            ? { photo, photoLatitude: photoGeo.latitude, photoLongitude: photoGeo.longitude }
            : {}),
          ...(proof ? { proof } : {}),
          ...(mobileVerified ? { mobileProof, otp: otpCode } : {}),
        }),
      });
      if (!result.pass) {
        setFormError('The registration was saved. Ask reception for the pass.');
        return;
      }
      const more: PassEntry[] = [];
      result.members.forEach((member, index) => {
        if (member.pass) more.push({ pass: member.pass, photoSrc: members[index]?.photo || '', signatureSrc: members[index]?.signature || '' });
      });
      onPass({ pass: result.pass, photo: photo || keptPhoto, signature, more });
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  const visitorTotal = Math.max(1, Number(form.visitorCount) || 1);

  return (
    <form className="visit-form" onSubmit={onSubmit} noValidate>
      <p className="visit-kicker">Visitor ID assigned when you submit</p>
      <h1>{heading}</h1>
      {formError ? <p className="form-error">{formError}</p> : null}
      <div className="visit-grid">
        {lockLocation ? (
          <p className="location-fixed span-2">
            {locations.find((location) => location.id === form.locationId)?.name ?? 'This location'}
          </p>
        ) : (
        <Block
          className="span-2"
          label="Location"
          required
          error={fieldErrors.locationId}
          hint={locations.length ? 'The site you are visiting.' : 'Locations are still loading.'}
        >
          <div className="option-row">
            {locations.map((location) => {
              const selected = form.locationId === location.id;
              return (
                <button
                  key={location.id}
                  type="button"
                  className={`option-card${selected ? ' is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => chooseLocation(location.id)}
                >
                  <span className="option-icon" aria-hidden>
                    <BuildingIcon />
                  </span>
                  <span className="option-copy">
                    <strong>{location.name}</strong>
                    <small>{location.code}</small>
                  </span>
                  {selected ? <CheckMark /> : null}
                </button>
              );
            })}
          </div>
        </Block>
        )}
        <Field label="Visitor name" required error={fieldErrors.name}>
          <input
            value={form.name ?? ''}
            placeholder="Full name"
            onChange={(event) => setField('name', event.target.value)}
          />
        </Field>
        <div>
          <PhoneField
            required
            value={form.mobile ?? ''}
            error={fieldErrors.mobile}
            autoComplete="tel-national"
            onChange={(value) => {
              setField('mobile', value);
              setMobileProof('');
              setOtpCode('');
              setVerifiedMobile('');
            }}
          />
        </div>
        <Field label="Mail ID" error={fieldErrors.email} hint="Optional. Required when the mobile number is outside India.">
          <input
            type="email"
            value={form.email ?? ''}
            placeholder="name@email.com"
            onChange={(event) => {
              setField('email', event.target.value);
              if (isForeignMobile(form.mobile)) {
                setMobileProof('');
                setOtpCode('');
                setVerifiedMobile('');
              }
            }}
          />
        </Field>
        <MobileVerify
          mobile={form.mobile ?? ''}
          email={form.email ?? ''}
          canSend={isValidMobile(form.mobile)}
          verified={mobileVerified}
          onVerified={(proofValue, code) => {
            setMobileProof(proofValue);
            setOtpCode(code);
            setVerifiedMobile(normalizeMobile(form.mobile));
            setFieldErrors((current) => ({ ...current, mobile: '' }));
          }}
        />
        <Field className="span-2" label="Company" required error={fieldErrors.company}>
          <input
            value={form.company ?? ''}
            placeholder="Company name"
            onChange={(event) => setField('company', event.target.value)}
          />
        </Field>
        <div className="span-2">
          <PhotoCapture
            required
            value={photo}
            geo={photoGeo}
            storedSrc={keptPhoto}
            error={fieldErrors.photo}
            onChange={(next, geo) => {
              setPhoto(next);
              setPhotoGeo(geo);
              if (next) setKeptPhoto('');
              if (!next) setFaceConsent(false);
            }}
            onClear={() => {
              setPhoto('');
              setPhotoGeo(null);
              setFaceConsent(false);
              setKeptPhoto('');
            }}
          />
        </div>
        <Field label="Purpose" required error={fieldErrors.purposeId}>
          <select value={form.purposeId ?? ''} onChange={(event) => setField('purposeId', event.target.value)}>
            <option value="">Choose a purpose</option>
            {purposes.map((purpose) => (
              <option key={purpose.id} value={purpose.id}>
                {purpose.name}
              </option>
            ))}
          </select>
        </Field>
        {selectedPurpose?.isOther ? (
          <Field className="span-2" label="Custom purpose" required error={fieldErrors.customPurpose}>
            <input
              value={form.customPurpose ?? ''}
              placeholder="Describe the visit"
              onChange={(event) => setField('customPurpose', event.target.value)}
            />
          </Field>
        ) : null}
        <Block
          className="span-2"
          label="Host"
          required
          error={fieldErrors.host}
          hint={
            form.hostName
              ? `Selected ${form.hostName}.`
              : form.locationId
                ? 'Type a name. Matching hosts are listed.'
                : 'Choose a location before searching for a host.'
          }
        >
          <div className="search-input">
            <SearchIcon />
            <input
              value={hostQuery ?? ''}
              placeholder={form.locationId ? 'Type a host name' : 'Choose a location first'}
              disabled={!form.locationId}
              onFocus={() => {
                if (hostQuery.trim().length >= 1) setHostMenu(true);
              }}
              onBlur={() => window.setTimeout(() => setHostMenu(false), 180)}
              onChange={(event) => {
                const value = event.target.value;
                setHostQuery(value);
                setHostMenu(value.trim().length >= 1);
                if (form.hostEmployeeId && value !== form.hostName) {
                  setForm((current) => ({ ...current, hostEmployeeId: '', hostName: '', department: '' }));
                }
              }}
            />
            {hostMenu && hosts.length ? (
              <div className="host-results host-menu">
                {hosts.map((host) => (
                  <button
                    key={host.id}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setHostMenu(false);
                      setHostQuery(host.name);
                      setForm((current) => ({
                        ...current,
                        hostEmployeeId: host.id,
                        hostName: host.name,
                        department: host.departmentName,
                      }));
                      setHosts([]);
                    }}
                  >
                    <span className="host-pick-name">{host.name}</span>
                    {host.departmentName ? <span className="host-pick-dept">{host.departmentName}</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </Block>
        <Field label="Department" hint="Filled from the host you choose.">
          <input value={form.department ?? ''} readOnly placeholder="Chosen with the host" />
        </Field>
        <Field label="Visit date" required error={fieldErrors.visitDate}>
          <input
            type="date"
            value={form.visitDate ?? ''}
            onChange={(event) => setField('visitDate', event.target.value)}
          />
        </Field>
        <Field label="Arrival time" required error={fieldErrors.arrivalTime}>
          <input
            type="time"
            value={form.arrivalTime ?? ''}
            onChange={(event) => setField('arrivalTime', event.target.value)}
          />
        </Field>
        <Field className="span-2" label="Remarks" hint="Anything reception or your host should know.">
          <textarea
            value={form.remarks ?? ''}
            placeholder="Any special instructions for reception"
            onChange={(event) => setField('remarks', event.target.value)}
          />
        </Field>
        {members.length ? (
          <div className="span-2">
            <GroupMembers
              members={members}
              errors={fieldErrors}
              onChange={setMembers}
              onRemove={(index) => {
                setMembers((current) => current.filter((_, at) => at !== index));
                setField('visitorCount', String(Math.max(1, visitorTotal - 1)));
              }}
            />
          </div>
        ) : null}
        <div className="span-2">
          <SignaturePad required error={fieldErrors.signature} onChange={setSignature} />
        </div>
        <Block label="Visitors" error={fieldErrors.visitorCount}>
          <AddVisitorButton
            count={visitorTotal}
            onAdd={() => setField('visitorCount', String(Math.min(20, visitorTotal + 1)))}
          />
        </Block>
        <div className="span-2">
          <FaceConsent checked={faceConsent} onChange={setFaceConsent} />
          <PrivacyConsent
            checked={privacyConsent}
            error={fieldErrors.privacyConsent}
            onChange={(checked) => {
              setPrivacyConsent(checked);
              setFieldErrors((current) => ({ ...current, privacyConsent: '' }));
            }}
          />
        </div>
      </div>
      <div className="actions visit-actions">
        {hideBack ? null : (
        <button className="btn btn-secondary" type="button" onClick={onBack}>
          Back
        </button>
        )}
        <button className="btn btn-primary" type="submit" disabled={saving || !privacyConsent || !mobileVerified}>
          {saving ? 'Saving…' : members.length ? `Save ${members.length + 1} registrations` : 'Save registration'}
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  error,
  hint,
  required,
  className,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={fieldClass(className)}>
      <FieldLabel label={label} required={required} />
      {children}
      {hint ? <p className="field-hint">{hint}</p> : null}
      {error ? <span className="field-error">{error}</span> : null}
    </label>
  );
}

function Block({
  label,
  error,
  hint,
  required,
  className,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={fieldClass(className)}>
      <FieldLabel label={label} required={required} />
      {children}
      {hint ? <p className="field-hint">{hint}</p> : null}
      {error ? <span className="field-error">{error}</span> : null}
    </div>
  );
}

function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <span>
      {label}
      {required ? <em className="req"> *</em> : null}
    </span>
  );
}

function fieldClass(className?: string) {
  return className ? `field ${className}` : 'field';
}

function SearchIcon() {
  return (
    <svg className="search-glyph" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path d="M20 20l-3.2-3.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function CheckMark() {
  return (
    <span className="option-check" aria-hidden>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
        <path d="M5 12.5 9.2 16.7 19 7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function BuildingIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <path d="M4 20V7.2L12 3.5 20 7.2V20" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 20v-4.5h6V20" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 9.5h.01M12 9.5h.01M15 9.5h.01M9 13h.01M12 13h.01M15 13h.01" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function todayInput() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const date = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${date}`;
}

function nowTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}
