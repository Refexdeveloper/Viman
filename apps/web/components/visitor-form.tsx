'use client';

import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { ApiError, api } from '../lib/api';
import { PassPreview } from './pass-sheet';
import { PhotoCapture } from './photo-capture';

export type Purpose = { id: string; name: string; isOther: boolean };
type Host = { id: string; employeeCode: string; name: string; departmentName: string };

export type VisitorDraft = {
  name: string;
  mobile: string;
  email: string;
  company: string;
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
    company: '',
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
  initial,
  storedPhoto = '',
  proof,
  onBack,
  onPass,
}: {
  heading: string;
  purposes: Purpose[];
  initial?: Partial<VisitorDraft>;
  storedPhoto?: string;
  proof?: string;
  onBack: () => void;
  onPass: (pass: PassPreview, photo: string) => void;
}) {
  const [form, setForm] = useState<VisitorDraft>({ ...emptyDraft(), ...initial });
  const [photo, setPhoto] = useState('');
  const [keptPhoto, setKeptPhoto] = useState(storedPhoto);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [hosts, setHosts] = useState<Host[]>([]);
  const [hostQuery, setHostQuery] = useState(initial?.hostName ?? '');
  const [saving, setSaving] = useState(false);
  const selectedPurpose = purposes.find((purpose) => purpose.id === form.purposeId);

  function setField(key: keyof VisitorDraft, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  useEffect(() => {
    const query = hostQuery.trim();
    if (query.length < 2 || (form.hostEmployeeId && query === form.hostName)) {
      setHosts([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api<{ hosts: Host[] }>(`/public/hosts?q=${encodeURIComponent(query)}`)
        .then((data) => {
          if (cancelled) return;
          setHosts(data.hosts);
          setFieldErrors((current) => ({ ...current, host: data.hosts.length ? '' : 'No active host matches.' }));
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
  }, [hostQuery, form.hostEmployeeId, form.hostName]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = 'Enter the visitor name.';
    if (!validMobile(form.mobile)) next.mobile = 'Enter a valid mobile number.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid email.';
    if (!form.company.trim()) next.company = 'Enter the company.';
    if (!form.purposeId) next.purposeId = 'Choose a purpose.';
    if (selectedPurpose?.isOther && form.customPurpose.trim().length < 2) next.customPurpose = 'Enter the purpose.';
    if (!form.hostEmployeeId) next.host = 'Choose a host.';
    if (!form.visitDate) next.visitDate = 'Enter the visit date.';
    if (!form.arrivalTime) next.arrivalTime = 'Enter the arrival time.';
    if (!form.visitorCount || Number(form.visitorCount) < 1) next.visitorCount = 'Enter the number of visitors.';
    if (!photo && !keptPhoto) next.photo = 'Take a photograph.';
    setFieldErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const result = await api<{ pass: PassPreview | null }>('/public/registrations', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          email: form.email.trim(),
          company: form.company.trim(),
          purposeId: form.purposeId,
          customPurpose: form.customPurpose.trim(),
          hostEmployeeId: form.hostEmployeeId,
          visitorCount: Number(form.visitorCount),
          visitDate: form.visitDate,
          arrivalTime: form.arrivalTime,
          remarks: form.remarks.trim(),
          ...(photo ? { photo } : {}),
          ...(proof ? { proof } : {}),
        }),
      });
      if (!result.pass) {
        setFormError('The registration was saved. Ask reception for the pass.');
        return;
      }
      onPass(result.pass, photo || keptPhoto);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <h1>{heading}</h1>
      {formError ? <p className="form-error">{formError}</p> : null}
      <Field label="Visitor name" error={fieldErrors.name}>
        <input value={form.name} onChange={(event) => setField('name', event.target.value)} />
      </Field>
      <Field label="Mobile number" error={fieldErrors.mobile}>
        <input value={form.mobile} inputMode="tel" onChange={(event) => setField('mobile', event.target.value)} />
      </Field>
      <Field label="Email" error={fieldErrors.email}>
        <input type="email" value={form.email} onChange={(event) => setField('email', event.target.value)} />
      </Field>
      <Field label="Company" error={fieldErrors.company}>
        <input value={form.company} onChange={(event) => setField('company', event.target.value)} />
      </Field>
      <PhotoCapture
        value={photo}
        storedSrc={keptPhoto}
        error={fieldErrors.photo}
        onChange={setPhoto}
        onClear={() => {
          setPhoto('');
          setKeptPhoto('');
        }}
      />
      <Field label="Purpose" error={fieldErrors.purposeId}>
        <select value={form.purposeId} onChange={(event) => setField('purposeId', event.target.value)}>
          <option value="">Choose a purpose</option>
          {purposes.map((purpose) => (
            <option key={purpose.id} value={purpose.id}>
              {purpose.name}
            </option>
          ))}
        </select>
      </Field>
      {selectedPurpose?.isOther ? (
        <Field label="Custom purpose" error={fieldErrors.customPurpose}>
          <input value={form.customPurpose} onChange={(event) => setField('customPurpose', event.target.value)} />
        </Field>
      ) : null}
      <div className="field">
        <span>Host</span>
        <input
          value={hostQuery}
          placeholder="Name or code"
          onChange={(event) => setHostQuery(event.target.value)}
        />
        {form.hostName ? <p className="hint">Selected: {form.hostName}. {form.department}</p> : null}
        {fieldErrors.host ? <span className="field-error">{fieldErrors.host}</span> : null}
        {hosts.length ? (
          <div className="host-results">
            {hosts.map((host) => (
              <button
                key={host.id}
                type="button"
                onClick={() => {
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
                {host.name} · {host.employeeCode} · {host.departmentName || 'No department'}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <Field label="Department">
        <input value={form.department} readOnly />
      </Field>
      <Field label="Number of visitors" error={fieldErrors.visitorCount}>
        <input
          type="number"
          min={1}
          max={20}
          value={form.visitorCount}
          onChange={(event) => setField('visitorCount', event.target.value)}
        />
      </Field>
      <Field label="Visit date" error={fieldErrors.visitDate}>
        <input type="date" value={form.visitDate} onChange={(event) => setField('visitDate', event.target.value)} />
      </Field>
      <Field label="Arrival time" error={fieldErrors.arrivalTime}>
        <input type="time" value={form.arrivalTime} onChange={(event) => setField('arrivalTime', event.target.value)} />
      </Field>
      <Field label="Remarks">
        <input value={form.remarks} onChange={(event) => setField('remarks', event.target.value)} />
      </Field>
      <div className="actions" style={{ marginTop: 16 }}>
        <button className="btn btn-secondary" type="button" onClick={onBack}>
          Back
        </button>
        <button className="btn btn-primary" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save registration'}
        </button>
      </div>
    </form>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : null}
    </label>
  );
}

function validMobile(value: string) {
  const digits = value.replace(/\D/g, '');
  const mobile = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(mobile);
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
