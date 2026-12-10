'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Dialog } from '../../../components/dialog';
import { PassPreview, PassSheet } from '../../../components/pass-sheet';
import { PhotoCapture } from '../../../components/photo-capture';
import { useStaff } from '../../../components/staff';
import { ApiError, api } from '../../../lib/api';

type Purpose = { id: string; name: string; isOther: boolean; active: boolean };
type Host = { id: string; employeeCode: string; name: string; departmentName: string };
type Registration = {
  id: string;
  registrationNo: string;
  name: string;
  mobile: string;
  email: string;
  company: string;
  purposeId: string;
  purposeName: string;
  isOther: boolean;
  customPurpose: string;
  hostEmployeeId: string;
  hostName: string;
  department: string;
  visitorCount: number;
  visitDate: string;
  arrivalTime: string;
  remarks: string;
  idProofType: string;
  idProofMasked: string;
  hasPhoto: boolean;
};

const EMPTY = {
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
  visitDate: '',
  arrivalTime: '',
  remarks: '',
};

function normalizeMobile(value: string) {
  const digits = value.replace(/\D/g, '');
  return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
}

function validMobile(value: string) {
  return /^[6-9]\d{9}$/.test(normalizeMobile(value));
}

export default function VisitorsPage() {
  const me = useStaff();
  const canView = me.user.permissions.includes('visitors.view');
  const canCreate = me.user.permissions.includes('visitors.create');
  const [purposes, setPurposes] = useState<Purpose[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState('');
  const [keptPhoto, setKeptPhoto] = useState<{ id: string; mobile: string; visitDate: string } | null>(null);
  const [passPhoto, setPassPhoto] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [pass, setPass] = useState<PassPreview | null>(null);
  const [reissueId, setReissueId] = useState('');
  const [reissueBusy, setReissueBusy] = useState(false);
  const [invite, setInvite] = useState<{ url: string; qrDataUrl: string } | null>(null);
  const [hosts, setHosts] = useState<Host[]>([]);
  const [hostQuery, setHostQuery] = useState('');
  const [rows, setRows] = useState<Registration[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [loading, setLoading] = useState(canView);
  const [listError, setListError] = useState('');

  useEffect(() => {
    if (!canCreate) return;
    api<{ purposes: Purpose[] }>('/purposes/active')
      .then((data) => setPurposes(data.purposes))
      .catch((err: unknown) => setFormError(err instanceof ApiError ? err.message : 'Something went wrong.'));
    api<{ url: string; qrDataUrl: string }>(
      `/visitor-registrations/phone-invite?origin=${encodeURIComponent(window.location.origin)}`,
    )
      .then(setInvite)
      .catch(() => setInvite({ url: '', qrDataUrl: '' }));
  }, [canCreate]);

  async function loadList(nextPage: number) {
    const data = await api<{ total: number; page: number; pageSize: number; registrations: Registration[] }>(
      `/visitor-registrations?page=${nextPage}`,
    );
    setRows(data.registrations);
    setTotal(data.total);
    setPage(data.page);
    setPageSize(data.pageSize);
  }

  useEffect(() => {
    if (!canView) return;
    loadList(1)
      .catch((err: unknown) => setListError(err instanceof ApiError ? err.message : 'Something went wrong.'))
      .finally(() => setLoading(false));
  }, [canView]);

  const selectedPurpose = purposes.find((purpose) => purpose.id === form.purposeId);

  function setField(key: keyof typeof EMPTY, value: string) {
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
      api<{ hosts: Host[] }>(`/visitor-registrations/hosts?q=${encodeURIComponent(query)}`)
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

  function openRow(row: Registration) {
    setForm({
      name: row.name,
      mobile: row.mobile,
      email: row.email,
      company: row.company,
      purposeId: row.purposeId,
      customPurpose: row.customPurpose,
      hostEmployeeId: row.hostEmployeeId,
      hostName: row.hostName,
      department: row.department,
      visitorCount: String(row.visitorCount),
      visitDate: row.visitDate,
      arrivalTime: row.arrivalTime,
      remarks: row.remarks,
    });
    setHostQuery(row.hostName);
    setPhoto('');
    setKeptPhoto(row.hasPhoto ? { id: row.id, mobile: row.mobile, visitDate: row.visitDate } : null);
    setNotice('');
    setFormError('');
    setFieldErrors({});
  }

  const keptMatch = Boolean(
    keptPhoto &&
      normalizeMobile(form.mobile) === normalizeMobile(keptPhoto.mobile) &&
      form.visitDate === keptPhoto.visitDate,
  );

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
    if (!photo && !keptMatch) next.photo = 'Take a photograph.';
    setFieldErrors(next);
    setFormError('');
    setNotice('');
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const body: Record<string, string | number> = {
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
      };
      if (photo) body.photo = photo;
      const result = await api<{ continued: boolean; registration: Registration; pass: PassPreview | null }>(
        '/visitor-registrations',
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      );
      setPass(result.pass);
      setPassPhoto(
        photo || (result.registration.hasPhoto ? `/backend/visitor-registrations/${result.registration.id}/photo` : ''),
      );
      setNotice(
        result.continued
          ? `Registration ${result.registration.registrationNo} was already open for this mobile and date. The saved details are shown.`
          : `Registered ${result.registration.registrationNo}.`,
      );
      if (canView) await loadList(1);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  async function issuePass() {
    if (!reissueId) return;
    setReissueBusy(true);
    setFormError('');
    try {
      const next = await api<PassPreview>(`/visitor-registrations/${reissueId}/pass`, { method: 'POST' });
      setPass(next);
      const row = rows.find((item) => item.id === reissueId);
      setPassPhoto(row?.hasPhoto ? `/backend/visitor-registrations/${reissueId}/photo` : '');
      setReissueId('');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong.');
      setReissueId('');
    } finally {
      setReissueBusy(false);
    }
  }

  if (!canView && !canCreate) return <p>You do not have access to this page.</p>;

  return (
    <>
      <div className="no-print">
      <div className="page-head">
        <div>
          <h1>Visitors</h1>
          <p className="lede">Register a visitor for a host and a visit date.</p>
        </div>
      </div>
      {canCreate && invite ? (
        <section className="panel panel-pad">
          <h2 className="panel-title">Register on a phone</h2>
          <p className="hint">
            The visitor scans this code from any network that can open this address. They can use the VIMAN app, or register in the browser. After saving, they can print a visitor ID.
          </p>
          {invite.qrDataUrl ? <img className="invite-qr" src={invite.qrDataUrl} alt="Registration QR" /> : null}
          {invite.url ? <p className="mono">{invite.url}</p> : (
            <p className="hint">Open Viman from an address the phone can reach. A private address such as 10.5.7.225 works on the company network. A public address works from any internet connection.</p>
          )}
          <p className="hint">
            Install the app from <a href="/viman.apk">the APK file</a>. A phone can download it from any network that can open this website.
          </p>
        </section>
      ) : null}
      {canCreate ? (
        <form className="panel panel-pad form-panel" onSubmit={onSubmit} noValidate>
          {formError ? <p className="form-error">{formError}</p> : null}
          {notice ? <p className="hint">{notice}</p> : null}
          <label className="field">
            <span>Visitor name</span>
            <input value={form.name} onChange={(event) => setField('name', event.target.value)} />
            {fieldErrors.name ? <span className="field-error">{fieldErrors.name}</span> : null}
          </label>
          <label className="field">
            <span>Mobile number</span>
            <input value={form.mobile} onChange={(event) => setField('mobile', event.target.value)} />
            {fieldErrors.mobile ? <span className="field-error">{fieldErrors.mobile}</span> : null}
          </label>
          <label className="field">
            <span>Email</span>
            <input type="email" value={form.email} onChange={(event) => setField('email', event.target.value)} />
            {fieldErrors.email ? <span className="field-error">{fieldErrors.email}</span> : null}
          </label>
          <label className="field">
            <span>Company</span>
            <input value={form.company} onChange={(event) => setField('company', event.target.value)} />
            {fieldErrors.company ? <span className="field-error">{fieldErrors.company}</span> : null}
          </label>
          <PhotoCapture
            value={photo}
            storedSrc={keptMatch && keptPhoto ? `/backend/visitor-registrations/${keptPhoto.id}/photo` : ''}
            error={fieldErrors.photo}
            onChange={setPhoto}
            onClear={() => setKeptPhoto(null)}
          />
          <label className="field">
            <span>Purpose</span>
            <select value={form.purposeId} onChange={(event) => setField('purposeId', event.target.value)}>
              <option value="">Choose a purpose</option>
              {purposes.map((purpose) => (
                <option key={purpose.id} value={purpose.id}>
                  {purpose.name}
                </option>
              ))}
            </select>
            {fieldErrors.purposeId ? <span className="field-error">{fieldErrors.purposeId}</span> : null}
          </label>
          {selectedPurpose?.isOther ? (
            <label className="field">
              <span>Custom purpose</span>
              <input value={form.customPurpose} onChange={(event) => setField('customPurpose', event.target.value)} />
              {fieldErrors.customPurpose ? <span className="field-error">{fieldErrors.customPurpose}</span> : null}
            </label>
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
          <label className="field">
            <span>Department</span>
            <input value={form.department} readOnly />
          </label>
          <label className="field">
            <span>Number of visitors</span>
            <input
              type="number"
              min={1}
              max={20}
              value={form.visitorCount}
              onChange={(event) => setField('visitorCount', event.target.value)}
            />
            {fieldErrors.visitorCount ? <span className="field-error">{fieldErrors.visitorCount}</span> : null}
          </label>
          <label className="field">
            <span>Visit date</span>
            <input type="date" value={form.visitDate} onChange={(event) => setField('visitDate', event.target.value)} />
            {fieldErrors.visitDate ? <span className="field-error">{fieldErrors.visitDate}</span> : null}
          </label>
          <label className="field">
            <span>Arrival time</span>
            <input type="time" value={form.arrivalTime} onChange={(event) => setField('arrivalTime', event.target.value)} />
            {fieldErrors.arrivalTime ? <span className="field-error">{fieldErrors.arrivalTime}</span> : null}
          </label>
          <label className="field">
            <span>Remarks</span>
            <input value={form.remarks} onChange={(event) => setField('remarks', event.target.value)} />
          </label>
          <div className="actions" style={{ marginTop: 16 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save registration'}
            </button>
          </div>
        </form>
      ) : null}
      {listError ? <p className="form-error">{listError}</p> : null}
      {canView && loading ? <p>Loading…</p> : null}
      {canView && !loading ? (
        <div className="panel">
          {rows.length === 0 ? (
            <p>No visitors are registered.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Visitor</th>
                  <th>Mobile</th>
                  <th>Host</th>
                  <th>Purpose</th>
                  <th>Date</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="mono">{row.registrationNo}</td>
                    <td>{row.name}</td>
                    <td>{row.mobile}</td>
                    <td>{row.hostName}</td>
                    <td>{row.isOther ? row.customPurpose : row.purposeName}</td>
                    <td>
                      {row.visitDate} {row.arrivalTime}
                    </td>
                    <td>
                      {canCreate ? (
                        <>
                          <button className="linkish" type="button" onClick={() => openRow(row)}>
                            Open
                          </button>{' '}
                          <button className="linkish" type="button" onClick={() => setReissueId(row.id)}>
                            Pass
                          </button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {total > pageSize ? (
            <div className="pager">
              <button className="btn btn-secondary" type="button" disabled={page <= 1} onClick={() => loadList(page - 1)}>
                Previous
              </button>
              <span>
                Page {page} of {Math.ceil(total / pageSize)}
              </span>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={page >= Math.ceil(total / pageSize)}
                onClick={() => loadList(page + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      </div>
      {pass ? <PassSheet pass={pass} photoSrc={passPhoto} onClose={() => setPass(null)} /> : null}
      {reissueId ? (
        <Dialog
          title="Print a new pass"
          body="This replaces the QR code on any pass already printed for this visit."
          confirmLabel="Issue pass"
          busy={reissueBusy}
          onConfirm={issuePass}
          onClose={() => {
            if (!reissueBusy) setReissueId('');
          }}
        />
      ) : null}
    </>
  );
}
