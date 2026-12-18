'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Dialog } from '../../../components/dialog';
import {
  AddVisitorButton,
  GroupMembers,
  MemberDraft,
  groupSize,
  membersPayload,
  resizeMembers,
  validateMembers,
} from '../../../components/group-members';
import { locationQuery, useScopedLocation } from '../../../components/location';
import { PassEntry, PassPreview, PassSheet } from '../../../components/pass-sheet';
import { PhoneField } from '../../../components/phone-field';
import { FaceConsent } from '../../../components/face-consent';
import { PhotoCapture } from '../../../components/photo-capture';
import { PrivacyConsent } from '../../../components/privacy-consent';
import { MobileVerify } from '../../../components/mobile-verify';
import { SignaturePad } from '../../../components/signature-pad';
import { canChooseLocation, isReception, isVisitorDesk, LocationOption, useStaff } from '../../../components/staff';
import { ApiError, api } from '../../../lib/api';
import { isForeignMobile, isValidMobile, normalizeMobile } from '../../../lib/phone';

type Purpose = { id: string; name: string; isOther: boolean; active: boolean };
type Host = { id: string; employeeCode: string; name: string; departmentName: string };
type Registration = {
  id: string;
  registrationNo: string;
  name: string;
  mobile: string;
  email: string;
  personalEmail: string;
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
  idProofNumber?: string;
  idProofName?: string;
  hasPhoto: boolean;
  status: string;
  printed: boolean;
  locationId: string;
  locationName: string;
  groupId: string | null;
  isGroupLead: boolean;
};

type SaveResult = {
  continued: boolean;
  registration: Registration;
  pass: PassPreview | null;
  members: { registration: Registration; pass: PassPreview | null }[];
};

type FaceSuggestion = {
  band: 'strong' | 'weak';
  score: number;
  canConfirm: boolean;
  autoCheckIn: false;
  registrationNo: string;
  name: string;
  visitorId?: string;
  mobile?: string;
  email?: string;
  personalEmail?: string;
  company?: string;
  photoRegistrationId?: string | null;
};

type KnownVisitor = {
  id: string;
  name: string;
  mobile: string;
  email: string;
  personalEmail: string;
  company: string;
  photoRegistrationId: string | null;
  photo: string;
};

const EMPTY = {
  name: '',
  mobile: '',
  email: '',
  personalEmail: '',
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
  idProofType: 'DRIVING_LICENCE',
  idProofNumber: '',
  idProofName: '',
};

const ID_PROOF_OPTIONS = [
  { value: 'DRIVING_LICENCE', label: 'Driving Licence', ocr: 'DRIVING LICENCE' },
  { value: 'PAN_CARD', label: 'PAN Card', ocr: 'PAN' },
  { value: 'VOTER_ID', label: 'Election Voter ID', ocr: 'VOTER ID' },
] as const;

function ocrTypeFor(proofType: string) {
  return ID_PROOF_OPTIONS.find((item) => item.value === proofType)?.ocr ?? '';
}

export default function VisitorsPage() {
  const me = useStaff();
  const visitorDesk = isVisitorDesk(me);
  const reception = isReception(me);
  const chooseLocationAllowed = canChooseLocation(me);
  const canView = me.user.permissions.includes('visitors.view');
  const canCreate = me.user.permissions.includes('visitors.create');
  const canCheck = me.user.permissions.includes('visitors.checkin');
  const [entry, setEntry] = useState<'home' | 'new' | 'return'>('home');
  const [purposes, setPurposes] = useState<Purpose[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState('');
  const [signature, setSignature] = useState('');
  const [photoGeo, setPhotoGeo] = useState<{ latitude: number; longitude: number } | null>(null);
  const [keptPhoto, setKeptPhoto] = useState<{ id: string; mobile: string; visitDate: string } | null>(null);
  const [passPhoto, setPassPhoto] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [mobileProof, setMobileProof] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [verifiedMobile, setVerifiedMobile] = useState('');
  const mobileVerified = !!mobileProof && verifiedMobile === normalizeMobile(form.mobile);
  const [faceConsent, setFaceConsent] = useState(false);
  const [faceBusy, setFaceBusy] = useState(false);
  const [faceNote, setFaceNote] = useState('');
  const [faceSuggestions, setFaceSuggestions] = useState<FaceSuggestion[]>([]);
  const [pass, setPass] = useState<PassPreview | null>(null);
  const [morePasses, setMorePasses] = useState<PassEntry[]>([]);
  const [members, setMembers] = useState<MemberDraft[]>([]);
  const [picked, setPicked] = useState('');
  const locationId = useScopedLocation(picked);
  const [reissueId, setReissueId] = useState('');
  const [reissueBusy, setReissueBusy] = useState(false);
  const [invite, setInvite] = useState<{ url: string; qrDataUrl: string; locationName?: string } | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [hosts, setHosts] = useState<Host[]>([]);
  const [hostQuery, setHostQuery] = useState('');
  const [hostMenu, setHostMenu] = useState(false);
  const [returnReady, setReturnReady] = useState(false);
  const [returnBusy, setReturnBusy] = useState(false);
  const [returnNote, setReturnNote] = useState('');
  const [visitorQuery, setVisitorQuery] = useState('');
  const [knownVisitors, setKnownVisitors] = useState<KnownVisitor[]>([]);
  const [rows, setRows] = useState<Registration[]>([]);
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [printing, setPrinting] = useState(false);
  const [loading, setLoading] = useState(canView);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrFileLabel, setOcrFileLabel] = useState('');
  const [listError, setListError] = useState('');

  useEffect(() => {
    if (!canCreate) return;
    api<{ purposes: Purpose[] }>('/purposes/active')
      .then((data) => setPurposes(data.purposes))
      .catch((err: unknown) => setFormError(err instanceof ApiError ? err.message : 'Something went wrong.'));
  }, [canCreate]);

  // Phone registration QR is scoped to the chosen location.
  useEffect(() => {
    if (!canCreate) return;
    if (!locationId) {
      setInvite(null);
      setInviteBusy(false);
      return;
    }
    let cancelled = false;
    setInviteBusy(true);
    api<{ url: string; qrDataUrl: string; locationName?: string }>(
      `/visitor-registrations/phone-invite?origin=${encodeURIComponent(window.location.origin)}&${locationQuery(locationId)}`,
    )
      .then((next) => {
        if (!cancelled) setInvite(next);
      })
      .catch(() => {
        if (!cancelled) setInvite({ url: '', qrDataUrl: '' });
      })
      .finally(() => {
        if (!cancelled) setInviteBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canCreate, locationId]);

  async function loadList(nextPage: number) {
    const params = new URLSearchParams({ page: String(nextPage), board: '1' });
    if (locationId) params.set('locationId', locationId);
    const data = await api<{ total: number; page: number; pageSize: number; registrations: Registration[] }>(
      `/visitor-registrations?${params}`,
    );
    setRows(data.registrations);
  }

  useEffect(() => {
    if (!canView) return;
    loadList(1)
      .catch((err: unknown) => setListError(err instanceof ApiError ? err.message : 'Something went wrong.'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, locationId]);

  useEffect(() => {
    setMembers((current) => resizeMembers(current, form.visitorCount));
  }, [form.visitorCount]);

  function chooseLocation(next: string) {
    setPicked(next);
    // A host belongs to one location, so the host has to be chosen again.
    setForm((current) => ({ ...current, hostEmployeeId: '', hostName: '', department: '' }));
    setHostQuery('');
    setHosts([]);
  }

  function resetForm() {
    setForm(EMPTY);
    setPhoto('');
    setSignature('');
    setPhotoGeo(null);
    setKeptPhoto(null);
    setHostQuery('');
    setHosts([]);
    setVisitorQuery('');
    setKnownVisitors([]);
    setReturnReady(false);
    setReturnBusy(false);
    setReturnNote('');
    setHostMenu(false);
    setFieldErrors({});
    setFormError('');
    setPrivacyConsent(false);
    setFaceConsent(false);
    setMembers([]);
    setMobileProof('');
    setOtpCode('');
    setVerifiedMobile('');
    setPass(null);
    setMorePasses([]);
    setPassPhoto('');
  }

  function openEntry(next: 'new' | 'return') {
    resetForm();
    setNotice('');
    setEntry(next);
  }

  function backToDesk(message: string) {
    resetForm();
    setNotice(message);
    setEntry('home');
  }

  const selectedPurpose = purposes.find((purpose) => purpose.id === form.purposeId);

  function setField(key: keyof typeof EMPTY, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  useEffect(() => {
    const query = hostQuery.trim();
    if (!locationId || (form.hostEmployeeId && query === form.hostName)) {
      setHosts([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api<{ hosts: Host[] }>(`/visitor-registrations/hosts?q=${encodeURIComponent(query)}&${locationQuery(locationId)}`)
        .then((data) => {
          if (cancelled) return;
          setHosts(data.hosts);
          setFieldErrors((current) => ({
            ...current,
            host: query.length >= 2 && data.hosts.length === 0 ? 'No active host matches.' : '',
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
  }, [hostQuery, form.hostEmployeeId, form.hostName, locationId, entry]);

  // Returning visitor: type a name or mobile and pick a match to fill the form.
  useEffect(() => {
    const query = visitorQuery.trim();
    if (!canCreate || query.length < 2) {
      setKnownVisitors([]);
      return;
    }
    // Already filled from a pick: "Name · mobile"
    if (query.includes(' · ')) {
      setKnownVisitors([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api<{ visitors: KnownVisitor[] }>(`/visitor-registrations/visitors?q=${encodeURIComponent(query)}`)
        .then((data) => {
          if (cancelled) return;
          setKnownVisitors(data.visitors);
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
  }, [visitorQuery, canCreate]);

  const keptMatch = Boolean(
    keptPhoto &&
      normalizeMobile(form.mobile) === normalizeMobile(keptPhoto.mobile) &&
      form.visitDate === keptPhoto.visitDate,
  );

  function confirmStrongMatch(suggestion: FaceSuggestion) {
    if (
      suggestion.band !== 'strong' ||
      !suggestion.canConfirm ||
      suggestion.autoCheckIn !== false ||
      !suggestion.visitorId ||
      !suggestion.mobile
    ) {
      return;
    }
    setForm((current) => ({
      ...current,
      name: suggestion.name,
      mobile: suggestion.mobile ?? '',
      email: suggestion.email || suggestion.personalEmail || '',
      personalEmail: '',
      company: suggestion.company ?? '',
    }));
    setFieldErrors((current) => ({
      ...current,
      name: '',
      mobile: '',
      email: '',
      personalEmail: '',
      company: '',
    }));
    setNotice(`Loaded ${suggestion.name}. This does not check them in. Check the visit details, then save.`);
  }

  async function matchReturning() {
    if (!isValidMobile(form.mobile)) {
      setReturnNote('Enter the mobile number they used last time.');
      return;
    }
    if (!photo) {
      setReturnNote('Take a photograph so the face can be matched.');
      return;
    }
    if (!locationId) {
      setReturnNote('This desk has no location.');
      return;
    }
    setReturnBusy(true);
    setReturnNote('');
    try {
      const typed = normalizeMobile(form.mobile);
      const [listed, faces] = await Promise.all([
        api<{ visitors: KnownVisitor[] }>(`/visitor-registrations/visitors?q=${encodeURIComponent(form.mobile.trim())}`),
        api<{ suggestions: FaceSuggestion[]; note: string | null }>('/visitor-registrations/face-suggest', {
          method: 'POST',
          body: JSON.stringify({ photo, locationId, faceMatchConsent: true }),
        }),
      ]);
      const byMobile = listed.visitors.find((visitor) => normalizeMobile(visitor.mobile) === typed);
      const byFace = faces.suggestions.find(
        (suggestion) =>
          suggestion.band === 'strong' &&
          suggestion.canConfirm &&
          suggestion.autoCheckIn === false &&
          normalizeMobile(suggestion.mobile) === typed,
      );
      if (!byMobile || !byFace || byFace.visitorId !== byMobile.id) {
        setReturnNote('The mobile number and the photograph do not match the same returning visitor.');
        return;
      }
      setForm((current) => ({
        ...current,
        name: byMobile.name ?? '',
        mobile: byMobile.mobile ?? current.mobile,
        email: byMobile.email || byMobile.personalEmail || '',
        personalEmail: '',
        company: byMobile.company ?? '',
      }));
      setKeptPhoto(
        byMobile.photoRegistrationId
          ? { id: byMobile.photoRegistrationId, mobile: byMobile.mobile, visitDate: form.visitDate }
          : null,
      );
      setFaceConsent(true);
      setNotice(`${byMobile.name} matched by mobile number and photograph. Check the visit, then save.`);
      setReturnReady(true);
    } catch (err) {
      setReturnNote(err instanceof ApiError ? err.message : 'The match could not be checked.');
    } finally {
      setReturnBusy(false);
    }
  }

  async function onFaceSuggest() {
    if (!faceConsent) {
      setFaceNote('Face matching needs the visitor’s consent.');
      return;
    }
    if (!photo) {
      setFaceNote('Take a photograph first.');
      return;
    }
    if (!locationId) {
      setFaceNote('Choose a location first.');
      return;
    }
    setFaceBusy(true);
    setFaceNote('');
    setFaceSuggestions([]);
    try {
      const result = await api<{ suggestions: FaceSuggestion[]; note: string | null }>('/visitor-registrations/face-suggest', {
        method: 'POST',
        body: JSON.stringify({ photo, locationId, faceMatchConsent: true }),
      });
      setFaceSuggestions(result.suggestions.filter((item) => item.autoCheckIn === false));
      setFaceNote(
        result.note ||
          (result.suggestions.length
            ? 'Confirm a strong match before using those details. A face match does not check anyone in.'
            : 'No returning visitor at this location in the retention window.'),
      );
    } catch (error) {
      setFaceNote(error instanceof ApiError ? error.message : 'Face matching failed.');
    } finally {
      setFaceBusy(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = 'Enter the visitor name.';
    if (!isValidMobile(form.mobile)) next.mobile = 'Enter a valid mobile number.';
    else if (!mobileVerified) next.mobile = 'Verify the code before saving.';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid mail id.';
    if (!form.company.trim()) next.company = 'Enter the company.';
    if (!locationId) next.locationId = 'Choose a location.';
    if (!form.purposeId) next.purposeId = 'Choose a purpose.';
    if (selectedPurpose?.isOther && form.customPurpose.trim().length < 2) next.customPurpose = 'Enter the purpose.';
    if (!form.hostEmployeeId) next.host = 'Choose a host.';
    if (!form.visitDate) next.visitDate = 'Enter the visit date.';
    if (!form.arrivalTime) next.arrivalTime = 'Enter the arrival time.';
    if (!form.visitorCount || Number(form.visitorCount) < 1) next.visitorCount = 'Enter the number of visitors.';
    if (!photo && !keptMatch) next.photo = 'Take a photograph.';
    if (!signature) next.signature = 'Sign in the signature box.';
    if (!privacyConsent) next.privacyConsent = 'Agree to the Privacy Notice & Terms and Conditions.';
    Object.assign(next, validateMembers(members, form.mobile));
    setFieldErrors(next);
    setFormError('');
    setNotice('');
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        mobile: form.mobile.trim(),
        email: form.email.trim(),
        personalEmail: '',
        company: form.company.trim(),
        locationId,
        purposeId: form.purposeId,
        customPurpose: form.customPurpose.trim(),
        hostEmployeeId: form.hostEmployeeId,
        visitorCount: groupSize(form.visitorCount),
        members: membersPayload(members),
        visitDate: form.visitDate,
        arrivalTime: form.arrivalTime,
        remarks: form.remarks.trim(),
        privacyConsent: true,
        faceMatchConsent: faceConsent,
        ...(signature ? { signature } : {}),
        ...(mobileVerified ? { mobileProof, otp: otpCode } : {}),
      };
      const proofNumber = form.idProofNumber.trim();
      const proofName = form.idProofName.trim();
      if (proofNumber || proofName) {
        if (form.idProofType) body.idProofType = form.idProofType;
        if (proofNumber) body.idProofNumber = proofNumber;
        if (proofName) body.idProofName = proofName;
      }
      if (photo) {
        if (photoGeo == null) {
          setFieldErrors((current) => ({
            ...current,
            photo: 'Allow location so latitude and longitude can be stored with the photograph.',
          }));
          setSaving(false);
          return;
        }
        body.photo = photo;
        body.photoLatitude = photoGeo.latitude;
        body.photoLongitude = photoGeo.longitude;
      }
      const result = await api<SaveResult>('/visitor-registrations', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      const everyone = result.members.length + 1;
      const saved = result.continued
        ? `Registration ${result.registration.registrationNo} was already open for this mobile and date.`
        : everyone > 1
          ? `Registered ${everyone} visitors. The group contact is ${result.registration.registrationNo}.`
          : `Registered ${result.registration.registrationNo}.`;
      if (visitorDesk) {
        backToDesk(saved);
      } else {
        setPass(result.pass);
        setPassPhoto(
          photo || (result.registration.hasPhoto ? `/backend/visitor-registrations/${result.registration.id}/photo` : ''),
        );
        setMorePasses(
          result.members.flatMap((member, index) =>
            member.pass
              ? [
                  {
                    pass: member.pass,
                    photoSrc:
                      members[index]?.photo ||
                      (member.registration.hasPhoto
                        ? `/backend/visitor-registrations/${member.registration.id}/photo`
                        : ''),
                    signatureSrc: members[index]?.signature || '',
                  },
                ]
              : [],
          ),
        );
        setNotice(saved);
      }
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
      setMorePasses([]);
      const row = rows.find((item) => item.id === reissueId);
      setPassPhoto(next.photo || (row?.hasPhoto ? `/backend/visitor-registrations/${reissueId}/photo` : ''));
      setReissueId('');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong.');
      setReissueId('');
    } finally {
      setReissueBusy(false);
    }
  }

  async function printBoard(chosen: Registration[]) {
    const open = chosen.filter((row) => (row.status || 'OPEN').toUpperCase() === 'OPEN');
    if (!open.length || printing) return;
    setPrinting(true);
    setListError('');
    try {
      const issued: PassEntry[] = [];
      for (const row of open) {
        const next = await api<PassPreview>(`/visitor-registrations/${row.id}/pass`, { method: 'POST' });
        issued.push({
          pass: next,
          photoSrc: next.photo || (row.hasPhoto ? `/backend/visitor-registrations/${row.id}/photo` : ''),
        });
      }
      const [first, ...rest] = issued;
      if (first) {
        setPass(first.pass);
        setPassPhoto(first.photoSrc ?? '');
        setMorePasses(rest);
      }
      setPickedIds((current) => current.filter((id) => !open.some((row) => row.id === id)));
      await loadList(1);
    } catch (err) {
      setListError(err instanceof ApiError ? err.message : 'The visitor card could not be printed.');
    } finally {
      setPrinting(false);
    }
  }

  async function moveVisit(action: 'check-in' | 'check-out', row: Registration) {
    setListError('');
    try {
      await api(`/visitor-registrations/${action}`, {
        method: 'POST',
        body: JSON.stringify({ registrationId: row.id }),
      });
      await loadList(1);
    } catch (err) {
      setListError(err instanceof ApiError ? err.message : 'The visit could not be updated.');
    }
  }

  async function onOcrFile(file: File | null) {
    setFieldErrors((current) => ({ ...current, ocr: '' }));
    if (!file) {
      setOcrFileLabel('');
      return;
    }
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) {
      setFieldErrors((current) => ({ ...current, ocr: 'Upload a JPG, PNG, or PDF.' }));
      setOcrFileLabel('');
      return;
    }
    if (file.size > 8_000_000) {
      setFieldErrors((current) => ({ ...current, ocr: 'The ID file is too large (max 8 MB).' }));
      setOcrFileLabel('');
      return;
    }
    setOcrFileLabel(file.name);
    setOcrBusy(true);
    setFormError('');
    setNotice('');
    try {
      const image = await readFileAsDataUrl(file);
      const documentType = ocrTypeFor(form.idProofType) || 'DRIVING LICENCE';
      const result = await api<{
        documentType: string;
        idProofType: string;
        idProofNumber: string;
        name: string;
        confidence: number | null;
      }>('/visitor-registrations/ocr', {
        method: 'POST',
        body: JSON.stringify({
          documentType,
          image,
        }),
      });
      setForm((current) => ({
        ...current,
        idProofType: result.idProofType || current.idProofType,
        idProofNumber: result.idProofNumber || current.idProofNumber,
        idProofName: result.name || current.idProofName,
        name: current.name.trim() ? current.name : result.name || current.name,
      }));
      const conf =
        typeof result.confidence === 'number' ? ` Confidence ${Math.round(result.confidence * 100)}%.` : '';
      setNotice(
        `OCR filled ID details from ${result.documentType}. Confirm number and name, then save.${conf}`,
      );
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'OCR failed.');
    } finally {
      setOcrBusy(false);
    }
  }

  if (!canView && !canCreate) return <p>You do not have access to this page.</p>;

  return (
    <>
      <div className="no-print desk-visitors visit-shell">
      <div className="page-head">
        <div>
          <h1>{visitorDesk && entry === 'return' ? 'Returning visitor' : visitorDesk ? 'Registration' : 'Visitors'}</h1>
          <p className="lede">
            {reception
              ? 'Print a card, check a visitor in, then check them out when they leave.'
              : visitorDesk
                ? 'Show this code, or register a new or returning visitor on this screen.'
                : 'Register a visitor for a host and a visit date.'}
          </p>
        </div>
      </div>
      {!visitorDesk && chooseLocationAllowed ? (
      <section className="visit-card">
        <LocationCards
          locations={me.locations}
          fixed={me.user.location}
          value={picked}
          allowAll={!canCreate}
          onChange={chooseLocation}
        />
        {fieldErrors.locationId ? <span className="field-error">{fieldErrors.locationId}</span> : null}
      </section>
      ) : null}
      {canCreate && !reception && (!visitorDesk || entry === 'home') ? (
        <section className="visit-card invite-panel">
          <h2 className="panel-title">Scan for registration</h2>
          {visitorDesk && notice ? <p className="hint">{notice}</p> : null}
          {!locationId ? (
            <p className="hint">Choose a location to show the registration QR code.</p>
          ) : inviteBusy && !invite ? (
            <p className="hint">Loading QR…</p>
          ) : invite?.qrDataUrl ? (
            <div className="qr-stage">
              <div className="qr-frame">
                <img className="invite-qr" src={invite.qrDataUrl} alt="Phone registration QR" />
              </div>
              <p className="qr-caption">Point the phone camera at this code</p>
            </div>
          ) : (
            <p className="hint">
              Could not build a phone link from this desk address. Open the desk from a LAN IP (for example
              http://192.168.x.x:3000) or a hostname the phone can open, then refresh.
            </p>
          )}
          {visitorDesk ? (
            <div className="lane-row">
              <button className="lane-card lane-blue" type="button" onClick={() => openEntry('new')}>
                <span className="lane-icon" aria-hidden>
                  <PersonPlusIcon />
                </span>
                <span className="lane-copy">
                  <strong>New visitor <span className="lane-arrow">→</span></strong>
                  <small>First visit at this site</small>
                </span>
                <span className="lane-bar" aria-hidden />
              </button>
              <button className="lane-card lane-orange" type="button" onClick={() => openEntry('return')}>
                <span className="lane-icon" aria-hidden>
                  <PersonBackIcon />
                </span>
                <span className="lane-copy">
                  <strong>Returning visitor <span className="lane-arrow">→</span></strong>
                  <small>We already have their details</small>
                </span>
                <span className="lane-bar" aria-hidden />
              </button>
            </div>
          ) : null}
        </section>
      ) : null}
      {visitorDesk && entry === 'return' && !returnReady ? (
        <section className="visit-card visit-form">
          <h2>Returning visitor</h2>
          <p className="hint">Enter the mobile number and take a photograph. Both have to match the same person.</p>
          {returnNote ? <p className="form-error">{returnNote}</p> : null}
          <PhoneField
            value={form.mobile ?? ''}
            onChange={(value) => {
              setField('mobile', value);
              setReturnNote('');
            }}
          />
          <PhotoCapture
            value={photo}
            geo={photoGeo}
            hint="The photograph is compared with the face stored for this mobile number."
            onChange={(next, geo) => {
              setPhoto(next);
              setPhotoGeo(geo);
              setReturnNote('');
            }}
            onClear={() => {
              setPhoto('');
              setPhotoGeo(null);
            }}
          />
          <div className="actions" style={{ marginTop: 16 }}>
            <button className="btn btn-secondary" type="button" onClick={() => setEntry('home')}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" disabled={returnBusy} onClick={() => void matchReturning()}>
              {returnBusy ? 'Matching…' : 'Match visitor'}
            </button>
          </div>
        </section>
      ) : null}
      {canCreate && !reception && (!visitorDesk || entry === 'new' || (entry === 'return' && returnReady)) ? (
        <form className="visit-card visit-form" onSubmit={onSubmit} noValidate>
          <p className="visit-kicker">Visitor ID assigned when you save</p>
          <h2>{entry === 'return' ? 'Returning visitor' : entry === 'new' ? 'New visitor' : 'Register a visitor'}</h2>
          {formError ? <p className="form-error">{formError}</p> : null}
          {notice ? <p className="hint">{notice}</p> : null}
          <div className="visit-grid">
          {!visitorDesk ? (
          <>
          <div className="field span-2">
            <span>Returning visitor</span>
            <div className="search-input">
              <SearchIcon />
              <input
                value={visitorQuery}
                placeholder="Search by name or mobile number"
                onChange={(event) => setVisitorQuery(event.target.value)}
              />
            </div>
            <p className="field-hint">Their saved details fill the form when you pick a match.</p>
          </div>
          {knownVisitors.length ? (
            <div className="host-results">
              {knownVisitors.map((visitor) => (
                <button
                  key={visitor.id}
                  type="button"
                  onClick={() => {
                    setForm((current) => ({
                      ...current,
                      name: visitor.name ?? '',
                      mobile: visitor.mobile ?? '',
                      email: visitor.email || visitor.personalEmail || '',
                      personalEmail: '',
                      company: visitor.company ?? '',
                    }));
                    setPhoto('');
                    setPhotoGeo(null);
                    setKeptPhoto(
                      visitor.photoRegistrationId
                        ? { id: visitor.photoRegistrationId, mobile: visitor.mobile, visitDate: form.visitDate }
                        : null,
                    );
                    setVisitorQuery(`${visitor.name} · ${visitor.mobile}`);
                    setKnownVisitors([]);
                    setFieldErrors((current) => ({
                      ...current,
                      name: '',
                      mobile: '',
                      email: '',
                      personalEmail: '',
                      company: '',
                      photo: '',
                    }));
                    setNotice(`Loaded ${visitor.name}. Check the visit details, then save.`);
                  }}
                >
                  {visitor.name} · {visitor.mobile}
                  {visitor.company ? ` · ${visitor.company}` : ''}
                </button>
              ))}
            </div>
          ) : null}
          </>
          ) : null}
          <label className="field">
            <span>Visitor name</span>
            <input value={form.name ?? ''} onChange={(event) => setField('name', event.target.value)} />
            {fieldErrors.name ? <span className="field-error">{fieldErrors.name}</span> : null}
          </label>
          <div>
            <PhoneField
              value={form.mobile ?? ''}
              error={fieldErrors.mobile}
              onChange={(value) => {
                setField('mobile', value);
                setMobileProof('');
                setOtpCode('');
                setVerifiedMobile('');
              }}
            />
          </div>
          <label className="field">
            <span>Mail ID</span>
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
              {fieldErrors.email ? <span className="field-error">{fieldErrors.email}</span> : null}
          </label>
          <MobileVerify
            mobile={form.mobile ?? ''}
            email={form.email ?? ''}
            canSend={isValidMobile(form.mobile)}
            verified={mobileVerified}
            onVerified={(proof, code) => {
              setMobileProof(proof);
              setOtpCode(code);
              setVerifiedMobile(normalizeMobile(form.mobile));
              setFieldErrors((current) => ({ ...current, mobile: '' }));
            }}
          />
          <label className="field span-2">
            <span>Company</span>
            <input value={form.company ?? ''} placeholder="Company name" onChange={(event) => setField('company', event.target.value)} />
            {fieldErrors.company ? <span className="field-error">{fieldErrors.company}</span> : null}
          </label>
          <div className="field span-2">
            <span>ID proof</span>
            <div className="option-row">
              {ID_PROOF_OPTIONS.map((item) => {
                const selected = (form.idProofType ?? 'DRIVING_LICENCE') === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    className={`option-card${selected ? ' is-selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => {
                      setForm((current) => ({
                        ...current,
                        idProofType: item.value,
                        idProofNumber: '',
                        idProofName: '',
                      }));
                      setOcrFileLabel('');
                      setFieldErrors((current) => ({ ...current, ocr: '' }));
                    }}
                  >
                    <span className="option-icon option-letter" aria-hidden>
                      {item.label.slice(0, 1)}
                    </span>
                    <span className="option-copy">
                      <strong>{item.label}</strong>
                      <small>{item.ocr}</small>
                    </span>
                    {selected ? <CheckMark /> : null}
                  </button>
                );
              })}
            </div>
            <input
              className="id-file"
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              disabled={ocrBusy}
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                event.target.value = '';
                void onOcrFile(file);
              }}
            />
            {ocrBusy ? <p className="field-hint">Scanning with OCR…</p> : null}
            {ocrFileLabel && !ocrBusy ? <p className="field-hint">Last file: {ocrFileLabel}</p> : null}
            {fieldErrors.ocr ? <span className="field-error">{fieldErrors.ocr}</span> : null}
          </div>
          <label className="field">
            <span>ID proof number</span>
            <input
              value={form.idProofNumber ?? ''}
              onChange={(event) => setField('idProofNumber', event.target.value)}
              placeholder="Confirm after OCR"
            />
          </label>
          <label className="field">
            <span>Name on ID proof</span>
            <input
              value={form.idProofName ?? ''}
              onChange={(event) => setField('idProofName', event.target.value)}
              placeholder="Confirm after OCR"
            />
          </label>
          <div className="span-2">
          <PhotoCapture
            value={photo}
            geo={photoGeo}
            storedSrc={keptMatch && keptPhoto ? `/backend/visitor-registrations/${keptPhoto.id}/photo` : ''}
            error={fieldErrors.photo}
            onChange={(next, geo) => {
              setPhoto(next);
              setPhotoGeo(geo);
              setFaceSuggestions([]);
              setFaceNote('');
              if (next) setKeptPhoto(null);
              if (!next) setFaceConsent(false);
            }}
            onClear={() => {
              setKeptPhoto(null);
              setPhotoGeo(null);
              setFaceConsent(false);
              setFaceSuggestions([]);
              setFaceNote('');
            }}
          />
          {photo ? (
            <div className="field">
              <FaceConsent checked={faceConsent} onChange={setFaceConsent} />
              <div className="actions">
                <button className="btn btn-secondary" type="button" disabled={faceBusy || !faceConsent} onClick={() => void onFaceSuggest()}>
                  {faceBusy ? 'Looking…' : 'Suggest returning visitor'}
                </button>
              </div>
              {faceNote ? <p className="hint">{faceNote}</p> : null}
              {faceSuggestions.map((suggestion) => (
                <div key={`${suggestion.registrationNo}-${suggestion.band}-${suggestion.score}`}>
                  <p>
                    {suggestion.band === 'strong' ? 'Strong match' : 'Low confidence'} · {suggestion.name} ·{' '}
                    {suggestion.registrationNo} · {suggestion.score}
                  </p>
                  {suggestion.band === 'strong' && suggestion.canConfirm ? (
                    <button className="btn btn-secondary" type="button" onClick={() => confirmStrongMatch(suggestion)}>
                      Staff confirm and fill the form
                    </button>
                  ) : (
                    <p className="hint">
                      Not confident enough to treat this as the same person. Do not check anyone in from this photo.
                      Ask for their mobile or pass.
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : null}
          </div>
          <label className="field">
            <span>Purpose</span>
            <select value={form.purposeId ?? ''} onChange={(event) => setField('purposeId', event.target.value)}>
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
            <label className="field span-2">
              <span>Custom purpose</span>
              <input
                value={form.customPurpose ?? ''}
                onChange={(event) => setField('customPurpose', event.target.value)}
              />
              {fieldErrors.customPurpose ? <span className="field-error">{fieldErrors.customPurpose}</span> : null}
            </label>
          ) : null}
          <div className="field host-field">
            <span>Host</span>
            <div className="search-input">
              <SearchIcon />
              <input
                value={hostQuery ?? ''}
                placeholder={locationId ? 'Type a host name' : 'Choose a location first'}
                disabled={!locationId}
                onFocus={() => setHostMenu(true)}
                onBlur={() => window.setTimeout(() => setHostMenu(false), 180)}
                onChange={(event) => {
                  const value = event.target.value;
                  setHostQuery(value);
                  setHostMenu(true);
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
                        department: host.departmentName ?? '',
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
            {form.hostName ? <p className="hint">Selected: {form.hostName}. {form.department}</p> : null}
            {fieldErrors.host ? <span className="field-error">{fieldErrors.host}</span> : null}
          </div>
          <label className="field">
            <span>Department</span>
            <input value={form.department ?? ''} readOnly />
          </label>
          <label className="field">
            <span>Visit date</span>
            <input
              type="date"
              value={form.visitDate ?? ''}
              onChange={(event) => setField('visitDate', event.target.value)}
            />
            {fieldErrors.visitDate ? <span className="field-error">{fieldErrors.visitDate}</span> : null}
          </label>
          <label className="field">
            <span>Arrival time</span>
            <input
              type="time"
              value={form.arrivalTime ?? ''}
              onChange={(event) => setField('arrivalTime', event.target.value)}
            />
            {fieldErrors.arrivalTime ? <span className="field-error">{fieldErrors.arrivalTime}</span> : null}
          </label>
          <label className="field span-2">
            <span>Remarks</span>
            <textarea
              value={form.remarks ?? ''}
              placeholder="Any special instructions for reception"
              onChange={(event) => setField('remarks', event.target.value)}
            />
          </label>
          <div className="span-2">
          <SignaturePad
            required
            error={fieldErrors.signature}
            onChange={(value) => {
              setSignature(value);
              setFieldErrors((current) => ({ ...current, signature: '' }));
            }}
          />
          </div>
          <div className="field">
            <AddVisitorButton
              count={Math.max(1, Number(form.visitorCount) || 1)}
              onAdd={() =>
                setField('visitorCount', String(Math.min(20, (Number(form.visitorCount) || 1) + 1)))
              }
            />
            {fieldErrors.visitorCount ? <span className="field-error">{fieldErrors.visitorCount}</span> : null}
          </div>
          <div className="span-2">
            <GroupMembers
              members={members}
              errors={fieldErrors}
              onChange={setMembers}
              onRemove={(index) => {
                setMembers((current) => current.filter((_, at) => at !== index));
                setField('visitorCount', String(Math.max(1, (Number(form.visitorCount) || 1) - 1)));
              }}
            />
          </div>
          <div className="span-2">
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
            <button className="btn btn-primary" type="submit" disabled={saving || !privacyConsent || !mobileVerified}>
              {saving ? 'Saving…' : members.length ? `Save ${members.length + 1} registrations` : 'Save registration'}
            </button>
          </div>
        </form>
      ) : null}
      {!visitorDesk && listError ? <p className="form-error">{listError}</p> : null}
      {!visitorDesk && canView && loading ? <p>Loading…</p> : null}
      {!visitorDesk && canView && !loading ? (
        <ReceptionBoard
          rows={rows}
          pickedIds={pickedIds}
          printing={printing}
          canCreate={canCreate}
          canCheck={canCheck}
          onToggle={(id, on) =>
            setPickedIds((current) => (on ? [...current, id] : current.filter((item) => item !== id)))
          }
          onToggleAll={(ids, on) =>
            setPickedIds((current) => (on ? Array.from(new Set([...current, ...ids])) : current.filter((id) => !ids.includes(id))))
          }
          onPrint={(chosen) => void printBoard(chosen)}
          onMove={(action, row) => void moveVisit(action, row)}
        />
      ) : null}
      </div>
      {pass ? (
        <PassSheet
          pass={pass}
          photoSrc={passPhoto}
          signatureSrc={signature}
          more={morePasses}
          onClose={() => {
            setPass(null);
            setMorePasses([]);
          }}
        />
      ) : null}
      {reissueId ? (
        <Dialog
          title="Print a new pass"
          body="This replaces the pass already printed for this visit."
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

function visitLane(row: Registration) {
  const status = (row.status || 'OPEN').toUpperCase();
  if (status === 'CHECKED_OUT') return 'out';
  if (status === 'CHECKED_IN') return 'site';
  return 'print';
}

function ReceptionBoard({
  rows,
  pickedIds,
  printing,
  canCreate,
  canCheck,
  onToggle,
  onToggleAll,
  onPrint,
  onMove,
}: {
  rows: Registration[];
  pickedIds: string[];
  printing: boolean;
  canCreate: boolean;
  canCheck: boolean;
  onToggle: (id: string, on: boolean) => void;
  onToggleAll: (ids: string[], on: boolean) => void;
  onPrint: (rows: Registration[]) => void;
  onMove: (action: 'check-in' | 'check-out', row: Registration) => void;
}) {
  const waiting = rows.filter((row) => visitLane(row) === 'print');
  const onSite = rows.filter((row) => visitLane(row) === 'site');
  const left = rows.filter((row) => visitLane(row) === 'out');
  const waitingIds = waiting.map((row) => row.id);
  const allWaiting = waitingIds.length > 0 && waitingIds.every((id) => pickedIds.includes(id));
  const lanes = [
    { key: 'print', title: 'To print', hint: 'Print the card, then check in', tone: 'blue', count: waiting.length, rows: waiting },
    { key: 'site', title: 'On site', hint: 'Card printed, still inside', tone: 'green', count: onSite.length, rows: onSite },
    { key: 'out', title: 'Checked out', hint: 'Left the site', tone: 'red', count: left.length, rows: left },
  ] as const;
  return (
    <section className="desk-board">
      {canCreate ? (
        <div className="desk-board-tools">
          <button
            className="btn btn-secondary"
            type="button"
            disabled={!waiting.length || printing}
            onClick={() => onToggleAll(waitingIds, !allWaiting)}
          >
            {allWaiting ? 'Clear selection' : 'Select all'}
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={!pickedIds.length || printing}
            onClick={() => onPrint(rows.filter((row) => pickedIds.includes(row.id)))}
          >
            {printing ? 'Printing…' : `Print selected (${pickedIds.length})`}
          </button>
        </div>
      ) : null}
      <div className="desk-lanes">
        {lanes.map((lane) => (
          <section key={lane.key} className={`desk-lane desk-lane-${lane.tone}`}>
            <header>
              <div>
                <h2>{lane.title}</h2>
                <p>{lane.hint}</p>
              </div>
              <strong>{lane.count}</strong>
            </header>
            {lane.rows.length === 0 ? <p className="desk-empty">None</p> : null}
            <ul>
              {lane.rows.map((row) => {
                const purpose = row.isOther ? row.customPurpose : row.purposeName;
                const detail = [purpose, row.hostName, row.visitDate, row.locationName].filter(Boolean).join(' · ');
                const status = (row.status || 'OPEN').toUpperCase();
                return (
                  <li key={row.id}>
                    <div className="desk-person">
                      {status === 'OPEN' && canCreate ? (
                        <input
                          type="checkbox"
                          checked={pickedIds.includes(row.id)}
                          disabled={printing}
                          aria-label={`Select ${row.name}`}
                          onChange={(event) => onToggle(row.id, event.target.checked)}
                        />
                      ) : null}
                      {row.hasPhoto ? (
                        <img src={`/backend/visitor-registrations/${row.id}/photo`} alt="" />
                      ) : (
                        <span className="desk-photo-fallback" aria-hidden>
                          {row.name.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <div>
                        <strong>{row.name}</strong>
                        <span className="mono">{row.registrationNo}</span>
                        {detail ? <small>{detail}</small> : null}
                      </div>
                      <em>{status === 'CHECKED_OUT' ? 'Checked out' : status === 'CHECKED_IN' ? 'On site' : row.printed ? 'Check in' : 'To print'}</em>
                    </div>
                    {status === 'OPEN' || status === 'CHECKED_IN' ? (
                      <div className="desk-actions">
                        {status === 'OPEN' && canCreate ? (
                          <button className="linkish" type="button" disabled={printing} onClick={() => onPrint([row])}>
                            Print
                          </button>
                        ) : null}
                        {status === 'OPEN' && row.printed && canCheck ? (
                          <button className="linkish" type="button" onClick={() => onMove('check-in', row)}>
                            Check in
                          </button>
                        ) : null}
                        {status === 'CHECKED_IN' && canCheck ? (
                          <button className="linkish" type="button" onClick={() => onMove('check-out', row)}>
                            Check out
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}

function LocationCards({
  locations,
  fixed,
  value,
  allowAll,
  onChange,
}: {
  locations: LocationOption[];
  fixed: LocationOption | null;
  value: string;
  allowAll: boolean;
  onChange: (id: string) => void;
}) {
  const sites = fixed ? [fixed] : locations;
  return (
    <div className="field">
      <span>Location</span>
      <div className="option-row">
        {allowAll && !fixed ? (
          <button
            type="button"
            className={`option-card${!value ? ' is-selected' : ''}`}
            aria-pressed={!value}
            onClick={() => onChange('')}
          >
            <span className="option-copy">
              <strong>All locations</strong>
              <small>Every site</small>
            </span>
            {!value ? <CheckMark /> : null}
          </button>
        ) : null}
        {sites.map((location) => {
          const selected = fixed ? true : value === location.id;
          return (
            <button
              key={location.id}
              type="button"
              className={`option-card${selected ? ' is-selected' : ''}`}
              aria-pressed={selected}
              onClick={() => onChange(location.id)}
            >
              <span className="option-icon" aria-hidden>
                {location.name.slice(0, 1).toUpperCase()}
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
    </div>
  );
}

function PersonPlusIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.5 18.5c.7-2.6 2.8-4 5.5-4s4.8 1.4 5.5 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18 8v6M15 11h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function PersonBackIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="10" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4.2 18.5c.7-2.6 2.8-4 5.8-4 1.4 0 2.7.3 3.7.9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M16 15.5h4.2M18.2 13.4l2.2 2.1-2.2 2.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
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

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}
