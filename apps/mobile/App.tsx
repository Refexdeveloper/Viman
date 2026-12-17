import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Print from 'expo-print';
import { ReactNode, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LOGO_DATA_URL } from './logo-data';

const STORAGE_KEY = 'viman.apiBase';
const SUGGESTED = 'http://10.5.7.225:3000/backend';
const LOGO = require('./assets/refexone-logo.png');
const MAX_GROUP_SIZE = 20;

/** Kept in sync with apps/web/lib/phone.ts and apps/api/src/common/phone.ts */
const DIAL_COUNTRIES = [
  { code: 'IN', dial: '91', label: 'India', minLen: 10, maxLen: 10 },
  { code: 'AE', dial: '971', label: 'UAE', minLen: 8, maxLen: 9 },
  { code: 'SA', dial: '966', label: 'Saudi Arabia', minLen: 8, maxLen: 9 },
  { code: 'QA', dial: '974', label: 'Qatar', minLen: 8, maxLen: 8 },
  { code: 'OM', dial: '968', label: 'Oman', minLen: 8, maxLen: 8 },
  { code: 'KW', dial: '965', label: 'Kuwait', minLen: 8, maxLen: 8 },
  { code: 'BH', dial: '973', label: 'Bahrain', minLen: 8, maxLen: 8 },
  { code: 'SG', dial: '65', label: 'Singapore', minLen: 8, maxLen: 8 },
  { code: 'MY', dial: '60', label: 'Malaysia', minLen: 9, maxLen: 10 },
  { code: 'LK', dial: '94', label: 'Sri Lanka', minLen: 9, maxLen: 9 },
  { code: 'BD', dial: '880', label: 'Bangladesh', minLen: 10, maxLen: 10 },
  { code: 'NP', dial: '977', label: 'Nepal', minLen: 10, maxLen: 10 },
  { code: 'US', dial: '1', label: 'USA / Canada', minLen: 10, maxLen: 10 },
  { code: 'GB', dial: '44', label: 'United Kingdom', minLen: 10, maxLen: 10 },
  { code: 'AU', dial: '61', label: 'Australia', minLen: 9, maxLen: 9 },
  { code: 'DE', dial: '49', label: 'Germany', minLen: 10, maxLen: 11 },
  { code: 'FR', dial: '33', label: 'France', minLen: 9, maxLen: 9 },
  { code: 'PH', dial: '63', label: 'Philippines', minLen: 10, maxLen: 10 },
  { code: 'ID', dial: '62', label: 'Indonesia', minLen: 9, maxLen: 12 },
  { code: 'TH', dial: '66', label: 'Thailand', minLen: 9, maxLen: 9 },
  { code: 'CN', dial: '86', label: 'China', minLen: 11, maxLen: 11 },
  { code: 'JP', dial: '81', label: 'Japan', minLen: 10, maxLen: 10 },
  { code: 'KR', dial: '82', label: 'South Korea', minLen: 9, maxLen: 10 },
  { code: 'ZA', dial: '27', label: 'South Africa', minLen: 9, maxLen: 9 },
  { code: 'NG', dial: '234', label: 'Nigeria', minLen: 10, maxLen: 10 },
  { code: 'KE', dial: '254', label: 'Kenya', minLen: 9, maxLen: 9 },
  { code: 'EG', dial: '20', label: 'Egypt', minLen: 10, maxLen: 10 },
] as const;
const DEFAULT_DIAL = '91';
const BY_DIAL = [...DIAL_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);

type Purpose = { id: string; name: string; isOther: boolean };
type Site = { id: string; code: string; name: string };
type PhotoGeo = { latitude: number; longitude: number };
type Member = {
  name: string;
  mobile: string;
  email: string;
  photo: string;
  photoLatitude: number | null;
  photoLongitude: number | null;
  faceMatchConsent: boolean;
};
/** One visitor ID with the photograph shown on it. */
type PassItem = { pass: Pass; photo: string };
type SaveResult = { pass: Pass | null; members: { pass: Pass | null }[] };
type Host = { id: string; employeeCode: string; name: string; departmentName: string };
type Pass = {
  registrationNo: string;
  name: string;
  company: string;
  mobile: string;
  hostName: string;
  departmentName: string;
  purpose: string;
  visitDate: string;
  validUntil: string;
  locationName: string;
  qrDataUrl: string;
};

type FormState = {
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

export default function App() {
  const [ready, setReady] = useState(false);
  const [base, setBase] = useState('');
  const [inviteLocation, setInviteLocation] = useState('');
  const [screen, setScreen] = useState<'server' | 'form' | 'pass'>('server');
  const [passes, setPasses] = useState<PassItem[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function applyInvite(url: string | null) {
      const invite = parseVimanInvite(url);
      if (!invite || cancelled) return;
      if (invite.location) setInviteLocation(invite.location);
      if (invite.api) {
        const next = invite.api.replace(/\/$/, '');
        try {
          await request<{ purposes: Purpose[] }>(next, '/public/purposes');
          if (cancelled) return;
          await AsyncStorage.setItem(STORAGE_KEY, next);
          setBase(next);
          setScreen('form');
          return;
        } catch {
          // Fall through — keep prior base / server screen.
        }
      }
    }

    AsyncStorage.getItem(STORAGE_KEY)
      .then(async (saved) => {
        if (cancelled) return;
        if (saved) {
          setBase(saved);
          setScreen('form');
        } else {
          setBase(SUGGESTED);
        }
        const initial = await Linking.getInitialURL();
        await applyInvite(initial ?? null);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });

    const sub = Linking.addEventListener('url', ({ url }) => {
      void applyInvite(url);
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  if (!ready) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#9c4221" />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      {screen === 'server' ? (
        <ServerScreen
          initial={base}
          onSaved={(next) => {
            setBase(next);
            setScreen('form');
          }}
        />
      ) : null}
      {screen === 'form' ? (
        <RegisterScreen
          base={base}
          inviteLocationCode={inviteLocation}
          onPass={(next) => {
            setPasses(next);
            setScreen('pass');
          }}
          onChangeServer={() => setScreen('server')}
        />
      ) : null}
      {screen === 'pass' && passes.length ? (
        <PassScreen
          items={passes}
          onAgain={() => {
            setPasses([]);
            setScreen('form');
          }}
        />
      ) : null}
    </View>
  );
}

function ServerScreen({ initial, onSaved }: { initial: string; onSaved: (base: string) => void }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    const next = value.trim().replace(/\/$/, '');
    if (!/^https?:\/\/[^/\s]+(?::\d+)?(\/backend)?$/i.test(next)) {
      setError('Enter the hosted web address with /backend, such as http://10.5.7.225:3000/backend');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await request<{ purposes: Purpose[] }>(next, '/public/purposes');
      await AsyncStorage.setItem(STORAGE_KEY, next);
      onSaved(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The desk could not be reached.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
      <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Refex One" />
      <Text style={styles.title}>Connect to the desk</Text>
      <Text style={styles.lede}>
        Prefer scanning the desk QR — it opens registration with the server already set. Or enter the hosted web
        address with /backend (same Wi‑Fi or public host), for example http://10.5.7.225:3000/backend.
      </Text>
      <Text style={styles.label}>Desk address</Text>
      <TextInput
        value={value}
        onChangeText={setValue}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
        placeholder="http://10.5.7.225:3000/backend"
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable style={styles.primary} onPress={save} disabled={busy}>
        <Text style={styles.primaryText}>{busy ? 'Checking…' : 'Continue'}</Text>
      </Pressable>
    </ScrollView>
  );
}

function RegisterScreen({
  base,
  inviteLocationCode,
  onPass,
  onChangeServer,
}: {
  base: string;
  inviteLocationCode?: string;
  onPass: (passes: PassItem[]) => void;
  onChangeServer: () => void;
}) {
  const [purposes, setPurposes] = useState<Purpose[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [form, setForm] = useState<FormState>({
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
  });
  const [mode, setMode] = useState<'choice' | 'find' | 'form'>(inviteLocationCode ? 'form' : 'choice');
  const [findQuery, setFindQuery] = useState('');
  const [findRows, setFindRows] = useState<{ id: string; name: string; mobileMasked: string; mobileMatch?: boolean }[]>([]);
  const [pickedVisitor, setPickedVisitor] = useState<{ id: string; name: string; mobileMasked: string } | null>(null);
  const [findMobile, setFindMobile] = useState('');
  const [findError, setFindError] = useState('');
  const [findBusy, setFindBusy] = useState(false);
  const [visitorProof, setVisitorProof] = useState('');
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [faceConsent, setFaceConsent] = useState(false);
  const [hostQuery, setHostQuery] = useState('');
  const [hosts, setHosts] = useState<Host[]>([]);
  const [photo, setPhoto] = useState('');
  const [photoGeo, setPhotoGeo] = useState<PhotoGeo | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [otpRequired, setOtpRequired] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpWait, setOtpWait] = useState(0);
  const [mobileProof, setMobileProof] = useState('');
  const [verifiedMobile, setVerifiedMobile] = useState('');
  const mobileVerified = !!mobileProof && verifiedMobile === normalizeMobile(form.mobile);

  // Mobile verification is asked for only when the SMS service is set up.
  useEffect(() => {
    request<{ required: boolean }>(base, '/public/otp')
      .then((data) => setOtpRequired(data.required))
      .catch(() => setOtpRequired(false));
  }, [base]);

  // Returning visitor: search by name or mobile.
  useEffect(() => {
    if (mode !== 'find') return;
    const q = findQuery.trim();
    if (q.length < 2 || (pickedVisitor && q === pickedVisitor.name)) {
      setFindRows([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      request<{ visitors: { id: string; name: string; mobileMasked: string; mobileMatch?: boolean }[] }>(
        base,
        `/public/visitors?q=${encodeURIComponent(q)}`,
      )
        .then(async (data) => {
          if (cancelled) return;
          const exact = data.visitors.find((row) => row.mobileMatch);
          if (exact) {
            setFindRows([]);
            setPickedVisitor(exact);
            setFindMobile(q);
            await unlockReturning(exact.id, q);
            return;
          }
          setFindRows(data.visitors);
          setFindError(data.visitors.length ? '' : 'No visitor matches.');
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setFindError(err instanceof Error ? err.message : 'Something went wrong.');
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mode, findQuery, pickedVisitor, base]);

  async function unlockReturning(visitorId: string, mobileValue: string) {
    setFindBusy(true);
    setFindError('');
    try {
      const data = await request<{
        proof: string;
        visitor: {
          name: string;
          mobile: string;
          email: string;
          personalEmail: string;
          company: string;
          photo: string;
        };
        visit: {
          locationId: string;
          purposeId: string;
          customPurpose: string;
          hostEmployeeId: string;
          hostName: string;
          department: string;
          visitorCount: number;
          visitDate: string;
          arrivalTime: string;
          remarks: string;
        } | null;
      }>(base, '/public/visitors/match', {
        method: 'POST',
        body: JSON.stringify({ visitorId, mobile: mobileValue.trim() }),
      });
      setVisitorProof(data.proof);
      setForm((current) => ({
        ...current,
        name: data.visitor.name,
        mobile: data.visitor.mobile,
        email: data.visitor.email,
        personalEmail: data.visitor.personalEmail ?? '',
        company: data.visitor.company,
        ...(data.visit
          ? {
              locationId: data.visit.locationId,
              purposeId: data.visit.purposeId,
              customPurpose: data.visit.customPurpose,
              hostEmployeeId: data.visit.hostEmployeeId,
              hostName: data.visit.hostName,
              department: data.visit.department,
              visitorCount: String(Math.max(1, data.visit.visitorCount)),
              visitDate: data.visit.visitDate,
              arrivalTime: data.visit.arrivalTime,
              remarks: data.visit.remarks,
            }
          : {}),
      }));
      if (data.visit?.hostName) setHostQuery(data.visit.hostName);
      setPhoto(data.visitor.photo || '');
      setPhotoGeo(null);
      // Returning visitors who already proved their number by match still need OTP when SMS is on.
      // Reused photos from the server do not carry a new GPS fix — retake if a new capture is required.
      setMode('form');
    } catch (err) {
      setFindError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setFindBusy(false);
    }
  }

  // A different number needs its own code.
  useEffect(() => {
    setOtpSent(false);
    setOtpCode('');
  }, [form.mobile]);

  useEffect(() => {
    if (otpWait <= 0) return;
    const timer = setTimeout(() => setOtpWait((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [otpWait]);

  async function sendOtp() {
    setOtpBusy(true);
    setErrors((current) => ({ ...current, mobile: '' }));
    try {
      const result = await request<{ resendAfterSeconds: number }>(base, '/public/otp/send', {
        method: 'POST',
        body: JSON.stringify({ mobile: form.mobile.trim() }),
      });
      setOtpSent(true);
      setOtpCode('');
      setOtpWait(result.resendAfterSeconds);
    } catch (err) {
      setErrors((current) => ({ ...current, mobile: err instanceof Error ? err.message : 'Something went wrong.' }));
    } finally {
      setOtpBusy(false);
    }
  }

  async function verifyOtp() {
    setOtpBusy(true);
    setErrors((current) => ({ ...current, mobile: '' }));
    try {
      const result = await request<{ mobileProof: string }>(base, '/public/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ mobile: form.mobile.trim(), otp: otpCode.trim() }),
      });
      setMobileProof(result.mobileProof);
      setVerifiedMobile(normalizeMobile(form.mobile));
    } catch (err) {
      setErrors((current) => ({ ...current, mobile: err instanceof Error ? err.message : 'Something went wrong.' }));
    } finally {
      setOtpBusy(false);
    }
  }

  useEffect(() => {
    request<{ purposes: Purpose[] }>(base, '/public/purposes')
      .then((data) => setPurposes(data.purposes))
      .catch((err: unknown) => setFormError(err instanceof Error ? err.message : 'The form could not be loaded.'));
    request<{ locations: Site[] }>(base, '/public/locations')
      .then((data) => {
        setSites(data.locations);
        const fromQr = inviteLocationCode
          ? data.locations.find((site) => site.code.toLowerCase() === inviteLocationCode.toLowerCase())
          : undefined;
        if (fromQr) {
          setForm((current) => ({ ...current, locationId: fromQr.id }));
          setMode('form');
          return;
        }
        // Only one location is open for registration: choose it for the visitor.
        if (data.locations.length === 1) {
          setForm((current) => ({ ...current, locationId: current.locationId || data.locations[0].id }));
        }
      })
      .catch((err: unknown) => setFormError(err instanceof Error ? err.message : 'The form could not be loaded.'));
  }, [base, inviteLocationCode]);

  const purpose = purposes.find((item) => item.id === form.purposeId);

  function setField(key: keyof FormState, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function chooseSite(locationId: string) {
    // A host belongs to one location, so the host has to be chosen again.
    setForm((current) => ({ ...current, locationId, hostEmployeeId: '', hostName: '', department: '' }));
    setHostQuery('');
    setHosts([]);
    setErrors((current) => ({ ...current, locationId: '', host: '' }));
  }

  function setCount(value: string) {
    setField('visitorCount', value);
    const wanted = Math.min(Math.max(Math.floor(Number(value)) || 1, 1), MAX_GROUP_SIZE) - 1;
    setMembers((current) =>
      current.length >= wanted
        ? current.slice(0, wanted)
        : [
            ...current,
            ...Array.from({ length: wanted - current.length }, () => ({
              name: '',
              mobile: '',
              email: '',
              photo: '',
              photoLatitude: null,
              photoLongitude: null,
              faceMatchConsent: false,
            })),
          ],
    );
  }

  function setMember(index: number, patch: Partial<Member>) {
    setMembers((current) => current.map((member, at) => (at === index ? { ...member, ...patch } : member)));
  }

  async function takePhoto() {
    const result = await captureFace();
    if (result.error) {
      setErrors((current) => ({ ...current, photo: result.error }));
      return;
    }
    if (!result.dataUrl || !result.geo) return;
    setPhoto(result.dataUrl);
    setPhotoGeo(result.geo);
    setErrors((current) => ({ ...current, photo: '' }));
  }

  async function takeMemberPhoto(index: number) {
    const result = await captureFace();
    if (result.error) {
      setErrors((current) => ({ ...current, [`member-${index}-photo`]: result.error }));
      return;
    }
    if (!result.dataUrl || !result.geo) return;
    setMember(index, {
      photo: result.dataUrl,
      photoLatitude: result.geo.latitude,
      photoLongitude: result.geo.longitude,
    });
    setErrors((current) => ({ ...current, [`member-${index}-photo`]: '' }));
  }

  useEffect(() => {
    const query = hostQuery.trim();
    if (!form.locationId || query.length < 2 || (form.hostEmployeeId && query === form.hostName)) {
      setHosts([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      request<{ hosts: Host[] }>(
        base,
        `/public/hosts?q=${encodeURIComponent(query)}&locationId=${encodeURIComponent(form.locationId)}`,
      )
        .then((data) => {
          if (cancelled) return;
          setHosts(data.hosts);
          setErrors((current) => ({
            ...current,
            host: data.hosts.length ? '' : 'No active host matches at this location.',
          }));
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setFormError(err instanceof Error ? err.message : 'Something went wrong.');
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [base, hostQuery, form.hostEmployeeId, form.hostName, form.locationId]);

  async function submit() {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = 'Enter the visitor name.';
    if (!validMobile(form.mobile)) next.mobile = 'Enter a valid mobile number.';
    else if (otpRequired && !mobileVerified) next.mobile = 'Verify your mobile number with the code we send.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid work email.';
    if (form.personalEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.personalEmail.trim())) {
      next.personalEmail = 'Enter a valid personal email.';
    }
    if (!form.company.trim()) next.company = 'Enter the company.';
    if (!form.locationId) next.locationId = 'Choose a location.';
    if (!form.purposeId) next.purposeId = 'Choose a purpose.';
    if (purpose?.isOther && form.customPurpose.trim().length < 2) next.customPurpose = 'Enter the purpose.';
    if (!form.hostEmployeeId) next.host = 'Choose a host.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.visitDate)) next.visitDate = 'Enter the visit date as YYYY-MM-DD.';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.arrivalTime)) next.arrivalTime = 'Enter the arrival time as HH:MM.';
    if (!form.visitorCount || Number(form.visitorCount) < 1) next.visitorCount = 'Enter the number of visitors.';
    if (!photo) next.photo = 'Take a photograph.';
    else if (!photoGeo) next.photo = 'Allow location so latitude and longitude can be stored with the photograph.';
    if (!privacyConsent) next.privacyConsent = 'Agree to the Privacy Notice & Terms and Conditions.';
    const seen = new Set<string>([normalizeMobile(form.mobile)]);
    members.forEach((member, index) => {
      if (!member.name.trim()) next[`member-${index}-name`] = 'Enter the name.';
      const mobile = normalizeMobile(member.mobile);
      if (!validMobile(member.mobile)) next[`member-${index}-mobile`] = 'Enter a valid mobile number.';
      else if (seen.has(mobile)) next[`member-${index}-mobile`] = 'This number is already used in the group.';
      else seen.add(mobile);
      if (member.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email.trim())) {
        next[`member-${index}-email`] = 'Enter a valid email.';
      }
    });
    if (members.length && Object.keys(next).some((key) => key.startsWith('member-'))) {
      next.members = 'Complete the details of every visitor in the group.';
    }
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const count = members.length + 1;
      const result = await request<SaveResult>(base, '/public/registrations', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          email: form.email.trim(),
          personalEmail: form.personalEmail.trim(),
          company: form.company.trim(),
          locationId: form.locationId,
          purposeId: form.purposeId,
          customPurpose: form.customPurpose.trim(),
          hostEmployeeId: form.hostEmployeeId,
          visitorCount: count,
          members: members.map((member) => ({
            name: member.name.trim(),
            mobile: member.mobile.trim(),
            ...(member.email.trim() ? { email: member.email.trim() } : {}),
            ...(member.photo && member.photoLatitude != null && member.photoLongitude != null
              ? {
                  photo: member.photo,
                  photoLatitude: member.photoLatitude,
                  photoLongitude: member.photoLongitude,
                  faceMatchConsent: member.faceMatchConsent === true,
                }
              : {}),
          })),
          visitDate: form.visitDate,
          arrivalTime: form.arrivalTime,
          remarks: form.remarks.trim(),
          photo,
          photoLatitude: photoGeo!.latitude,
          photoLongitude: photoGeo!.longitude,
          privacyConsent: true,
          faceMatchConsent: faceConsent,
          ...(visitorProof ? { proof: visitorProof } : {}),
          ...(otpRequired && mobileVerified ? { mobileProof } : {}),
        }),
      });
      if (!result.pass) {
        setFormError('The registration was saved. Ask reception for the pass.');
        return;
      }
      const items: PassItem[] = [{ pass: result.pass, photo }];
      result.members.forEach((member, index) => {
        if (member.pass) items.push({ pass: member.pass, photo: members[index]?.photo ?? '' });
      });
      onPass(items);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  if (mode === 'choice') {
    return (
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Refex One" />
        <Text style={styles.title}>Register your visit</Text>
        <Pressable onPress={onChangeServer}>
          <Text style={styles.link}>Change desk address</Text>
        </Pressable>
        <Text style={styles.lede}>New visitor, or continue with details we already have.</Text>
        <Pressable style={styles.primary} onPress={() => setMode('form')}>
          <Text style={styles.primaryText}>New visitor</Text>
        </Pressable>
        <Pressable
          style={styles.secondary}
          onPress={() => {
            setFindQuery('');
            setFindRows([]);
            setPickedVisitor(null);
            setFindMobile('');
            setFindError('');
            setMode('find');
          }}
        >
          <Text style={styles.secondaryText}>Returning visitor</Text>
        </Pressable>
      </ScrollView>
    );
  }

  if (mode === 'find') {
    return (
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Refex One" />
        <Text style={styles.title}>Returning visitor</Text>
        <Text style={styles.lede}>Type your name or mobile number. Your saved details will appear when we find you.</Text>
        <Field label="Name or mobile number" error={findError}>
          <TextInput
            value={findQuery}
            onChangeText={(value) => {
              setFindQuery(value);
              setPickedVisitor(null);
              setFindMobile('');
            }}
            style={styles.input}
            placeholder="Name or 10 digit mobile"
          />
        </Field>
        {findRows.map((row) => (
          <Pressable
            key={row.id}
            style={styles.choice}
            onPress={() => {
              setPickedVisitor(row);
              setFindQuery(row.name);
              setFindRows([]);
              setFindError('');
            }}
          >
            <Text style={styles.choiceText}>
              {row.name} · {row.mobileMasked}
            </Text>
          </Pressable>
        ))}
        {pickedVisitor ? (
          <Field label="Confirm mobile number">
            <PhoneInput value={findMobile} onChange={setFindMobile} />
          </Field>
        ) : null}
        {findBusy ? <Text style={styles.hint}>Looking up your details…</Text> : null}
        <Pressable
          style={[styles.primary, !pickedVisitor || findBusy ? styles.disabled : null]}
          disabled={!pickedVisitor || findBusy}
          onPress={() => pickedVisitor && unlockReturning(pickedVisitor.id, findMobile)}
        >
          <Text style={styles.primaryText}>{findBusy ? 'Checking…' : 'Show my details'}</Text>
        </Pressable>
        <Pressable style={styles.secondary} onPress={() => setMode('choice')}>
          <Text style={styles.secondaryText}>Back</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Refex One" />
        <Text style={styles.title}>{visitorProof ? 'Returning visitor' : 'Register your visit'}</Text>
        <Pressable onPress={onChangeServer}>
          <Text style={styles.link}>Change desk address</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setVisitorProof('');
            setMode('choice');
          }}
        >
          <Text style={styles.link}>Back to options</Text>
        </Pressable>
        {formError ? <Text style={styles.error}>{formError}</Text> : null}
        <Text style={styles.label}>Location</Text>
        <View style={styles.choices}>
          {sites.map((site) => (
            <Pressable
              key={site.id}
              style={form.locationId === site.id ? styles.choiceOn : styles.choice}
              onPress={() => chooseSite(site.id)}
            >
              <Text style={form.locationId === site.id ? styles.choiceOnText : styles.choiceText}>{site.name}</Text>
            </Pressable>
          ))}
        </View>
        {errors.locationId ? <Text style={styles.error}>{errors.locationId}</Text> : null}
        <Field label="Visitor name" error={errors.name}>
          <TextInput value={form.name} onChangeText={(value) => setField('name', value)} style={styles.input} />
        </Field>
        <Field label="Mobile number" error={errors.mobile}>
          <PhoneInput value={form.mobile} onChange={(value) => setField('mobile', value)} />
        </Field>
        {otpRequired ? (
          mobileVerified ? (
            <Text style={styles.hint}>Mobile number verified.</Text>
          ) : !otpSent ? (
            <Pressable
              style={[styles.secondary, !validMobile(form.mobile) || otpBusy ? styles.disabled : null]}
              disabled={!validMobile(form.mobile) || otpBusy}
              onPress={sendOtp}
            >
              <Text style={styles.secondaryText}>{otpBusy ? 'Sending…' : 'Send code to this mobile'}</Text>
            </Pressable>
          ) : (
            <View>
              <Field label="6 digit code">
                <TextInput
                  value={otpCode}
                  onChangeText={(value) => setOtpCode(value.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  maxLength={6}
                  style={styles.input}
                />
              </Field>
              <Pressable
                style={[styles.primary, otpCode.length !== 6 || otpBusy ? styles.disabled : null]}
                disabled={otpCode.length !== 6 || otpBusy}
                onPress={verifyOtp}
              >
                <Text style={styles.primaryText}>{otpBusy ? 'Checking…' : 'Verify'}</Text>
              </Pressable>
              <Pressable
                style={[styles.secondary, otpWait > 0 || otpBusy ? styles.disabled : null]}
                disabled={otpWait > 0 || otpBusy}
                onPress={sendOtp}
              >
                <Text style={styles.secondaryText}>{otpWait > 0 ? `Send again in ${otpWait}s` : 'Send again'}</Text>
              </Pressable>
            </View>
          )
        ) : null}
        <Field label="Work email" error={errors.email}>
          <TextInput
            value={form.email}
            onChangeText={(value) => setField('email', value)}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />
        </Field>
        <Field label="Personal email" error={errors.personalEmail}>
          <TextInput
            value={form.personalEmail}
            onChangeText={(value) => setField('personalEmail', value)}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />
        </Field>
        <Field label="Company" error={errors.company}>
          <TextInput value={form.company} onChangeText={(value) => setField('company', value)} style={styles.input} />
        </Field>
        <Text style={styles.label}>Photograph</Text>
        {photo ? <Image source={{ uri: photo }} style={styles.photo} /> : <Text style={styles.hint}>A photograph is required. Location is captured with the photo.</Text>}
        {photo && photoGeo ? (
          <Text style={styles.hint}>
            Photo location: {photoGeo.latitude.toFixed(5)}, {photoGeo.longitude.toFixed(5)}
          </Text>
        ) : null}
        <View style={styles.row}>
          <Pressable style={styles.secondary} onPress={takePhoto}>
            <Text style={styles.secondaryText}>{photo ? 'Retake photograph' : 'Take photograph'}</Text>
          </Pressable>
          {photo ? (
            <Pressable
              style={styles.secondary}
              onPress={() => {
                setPhoto('');
                setPhotoGeo(null);
                setErrors((current) => ({ ...current, photo: '' }));
              }}
            >
              <Text style={styles.secondaryText}>Clear photograph</Text>
            </Pressable>
          ) : null}
        </View>
        {errors.photo ? <Text style={styles.error}>{errors.photo}</Text> : null}
        <Text style={styles.label}>Purpose</Text>
        <View style={styles.choices}>
          {purposes.map((item) => (
            <Pressable
              key={item.id}
              style={form.purposeId === item.id ? styles.choiceOn : styles.choice}
              onPress={() => setField('purposeId', item.id)}
            >
              <Text style={form.purposeId === item.id ? styles.choiceOnText : styles.choiceText}>{item.name}</Text>
            </Pressable>
          ))}
        </View>
        {errors.purposeId ? <Text style={styles.error}>{errors.purposeId}</Text> : null}
        {purpose?.isOther ? (
          <Field label="Custom purpose" error={errors.customPurpose}>
            <TextInput
              value={form.customPurpose}
              onChangeText={(value) => setField('customPurpose', value)}
              style={styles.input}
            />
          </Field>
        ) : null}
        <Text style={styles.label}>Host</Text>
        <TextInput
          value={hostQuery}
          onChangeText={setHostQuery}
          placeholder={form.locationId ? 'Name or code' : 'Choose a location first'}
          editable={Boolean(form.locationId)}
          style={styles.input}
        />
        {form.hostName ? (
          <Text style={styles.hint}>
            Selected: {form.hostName}. {form.department}
          </Text>
        ) : null}
        {errors.host ? <Text style={styles.error}>{errors.host}</Text> : null}
        {hosts.map((host) => (
          <Pressable
            key={host.id}
            style={styles.host}
            onPress={() => {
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
            <Text>
              {host.name} · {host.employeeCode}
            </Text>
            <Text style={styles.hint}>{host.departmentName || 'No department'}</Text>
          </Pressable>
        ))}
        <Field label="Number of visitors" error={errors.visitorCount}>
          <TextInput
            value={form.visitorCount}
            onChangeText={setCount}
            keyboardType="number-pad"
            style={styles.input}
          />
        </Field>
        {members.length ? (
          <View style={styles.group}>
            <Text style={styles.groupTitle}>Other visitors in the group</Text>
            <Text style={styles.hint}>Each person gets their own registration and visitor ID.</Text>
            {errors.members ? <Text style={styles.error}>{errors.members}</Text> : null}
            {members.map((member, index) => (
              <View key={index} style={styles.member}>
                <Text style={styles.memberTitle}>Visitor {index + 2}</Text>
                <Field label="Name" error={errors[`member-${index}-name`]}>
                  <TextInput
                    value={member.name}
                    onChangeText={(value) => setMember(index, { name: value })}
                    style={styles.input}
                  />
                </Field>
                <Field label="Mobile number" error={errors[`member-${index}-mobile`]}>
                  <PhoneInput value={member.mobile} onChange={(value) => setMember(index, { mobile: value })} />
                </Field>
                <Field label="Email (optional)" error={errors[`member-${index}-email`]}>
                  <TextInput
                    value={member.email}
                    onChangeText={(value) => setMember(index, { email: value })}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    style={styles.input}
                  />
                </Field>
                <Text style={styles.label}>Photograph (optional)</Text>
                {member.photo ? <Image source={{ uri: member.photo }} style={styles.photo} /> : null}
                {member.photo && member.photoLatitude != null && member.photoLongitude != null ? (
                  <Text style={styles.hint}>
                    Photo location: {member.photoLatitude.toFixed(5)}, {member.photoLongitude.toFixed(5)}
                  </Text>
                ) : null}
                <View style={styles.row}>
                  <Pressable style={styles.secondary} onPress={() => takeMemberPhoto(index)}>
                    <Text style={styles.secondaryText}>{member.photo ? 'Retake photograph' : 'Take photograph'}</Text>
                  </Pressable>
                  {member.photo ? (
                    <Pressable
                      style={styles.secondary}
                      onPress={() =>
                        setMember(index, {
                          photo: '',
                          photoLatitude: null,
                          photoLongitude: null,
                          faceMatchConsent: false,
                        })
                      }
                    >
                      <Text style={styles.secondaryText}>Clear photograph</Text>
                    </Pressable>
                  ) : null}
                </View>
                {member.photo ? (
                  <Pressable
                    style={styles.consentRow}
                    onPress={() => setMember(index, { faceMatchConsent: !member.faceMatchConsent })}
                  >
                    <View style={[styles.checkbox, member.faceMatchConsent ? styles.checkboxOn : null]} />
                    <Text style={styles.consentCheck}>
                      This person agrees to optional face matching for this photograph.
                    </Text>
                  </Pressable>
                ) : null}
                {errors[`member-${index}-photo`] ? (
                  <Text style={styles.error}>{errors[`member-${index}-photo`]}</Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
        <Field label="Visit date" error={errors.visitDate}>
          <TextInput
            value={form.visitDate}
            onChangeText={(value) => setField('visitDate', value)}
            placeholder="YYYY-MM-DD"
            style={styles.input}
          />
        </Field>
        <Field label="Arrival time" error={errors.arrivalTime}>
          <TextInput
            value={form.arrivalTime}
            onChangeText={(value) => setField('arrivalTime', value)}
            placeholder="HH:MM"
            style={styles.input}
          />
        </Field>
        <Field label="Remarks">
          <TextInput value={form.remarks} onChangeText={(value) => setField('remarks', value)} style={styles.input} />
        </Field>
        <View style={styles.consentBox}>
          <Text style={styles.consentTitle}>Returning visitor face match</Text>
          <Text style={styles.consentCopy}>
            Optional. If you agree, Viman keeps a numeric description of this photograph so reception can suggest you on
            a later visit at the same location. Staff confirm any suggestion. A weak match is not used to check you in.
            The description is kept for 90 days, then deleted. It is not linked to Aadhaar and is not used as a watchlist
            or sent to law enforcement.
          </Text>
          <Pressable
            style={styles.consentRow}
            onPress={() => setFaceConsent((current) => !current)}
          >
            <View style={[styles.checkbox, faceConsent ? styles.checkboxOn : null]} />
            <Text style={styles.consentCheck}>
              I agree to optional face matching for returning visits at this location.
            </Text>
          </Pressable>
        </View>
        <View style={styles.consentBox}>
          <Text style={styles.consentTitle}>Privacy Notice & Consent</Text>
          <Text style={styles.consentCopy}>
            I agree to the collection and processing of my personal information, including my name, mobile number, email
            address and photograph, for visitor registration, identification, communication and premises security
            purposes, as described in the Privacy Notice & Terms and Conditions.
          </Text>
          <Text style={styles.consentCopy}>
            Please read the complete Privacy Notice before providing consent. Ask reception for the full notice, or open
            the visitor website Privacy Notice page.
          </Text>
          <Pressable
            style={styles.consentRow}
            onPress={() => {
              setPrivacyConsent((current) => !current);
              setErrors((current) => ({ ...current, privacyConsent: '' }));
            }}
          >
            <View style={[styles.checkbox, privacyConsent ? styles.checkboxOn : null]} />
            <Text style={styles.consentCheck}>
              I have read and agree to the Privacy Notice & Terms and Conditions.
            </Text>
          </Pressable>
          {errors.privacyConsent ? <Text style={styles.error}>{errors.privacyConsent}</Text> : null}
        </View>
        <Pressable style={[styles.primary, !privacyConsent || busy ? styles.disabled : null]} onPress={submit} disabled={busy || !privacyConsent}>
          <Text style={styles.primaryText}>{busy ? 'Saving…' : members.length ? `Save ${members.length + 1} registrations` : 'Save registration'}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function PassScreen({ items, onAgain }: { items: PassItem[]; onAgain: () => void }) {
  const [printError, setPrintError] = useState('');
  const [printing, setPrinting] = useState(false);

  async function printId() {
    setPrintError('');
    setPrinting(true);
    try {
      await Print.printAsync({ html: visitorIdsHtml(items) });
    } catch {
      setPrintError('This phone could not open printing.');
    } finally {
      setPrinting(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="Refex One" />
      <Text style={styles.title}>{items.length > 1 ? 'Visitor IDs' : 'Visitor ID'}</Text>
      <Text style={styles.lede}>
        {items.length > 1 ? 'Print these IDs, or show them at reception.' : 'Print this ID, or show it at reception.'}
      </Text>
      {items.map(({ pass, photo }) => (
        <View style={styles.card} key={pass.registrationNo}>
          <Image source={LOGO} style={styles.cardLogo} resizeMode="contain" />
          <Text style={styles.cardTitle}>VISITOR PASS</Text>
          {photo ? <Image source={{ uri: photo }} style={styles.photo} /> : null}
          <Text style={styles.cardName}>{pass.name.toUpperCase()}</Text>
          <Text style={styles.cardId}>Visitor ID: {pass.registrationNo}</Text>
          <Text style={styles.cardSection}>Visitor Details</Text>
          <Text style={styles.line}>Company {pass.company}</Text>
          <Text style={styles.line}>Mobile {formatMobile(pass.mobile)}</Text>
          <Text style={styles.line}>Purpose {pass.purpose}</Text>
          <Text style={styles.line}>Host {pass.hostName}</Text>
          <Text style={styles.line}>Department {pass.departmentName || '-'}</Text>
          <Text style={styles.line}>Date {formatDay(pass.visitDate)}</Text>
        </View>
      ))}
      {printError ? <Text style={styles.error}>{printError}</Text> : null}
      <Pressable style={styles.primary} onPress={printId} disabled={printing}>
        <Text style={styles.primaryText}>
          {printing ? 'Opening print…' : items.length > 1 ? `Print ${items.length} visitor IDs` : 'Print visitor ID'}
        </Text>
      </Pressable>
      <Pressable style={[styles.secondary, styles.again]} onPress={onAgain}>
        <Text style={styles.secondaryText}>Register another</Text>
      </Pressable>
    </ScrollView>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

/** viman://register?location=towers&api=http%3A%2F%2Fhost%3A3000%2Fbackend */
function parseVimanInvite(url: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'viman:') return null;
    const host = parsed.hostname || parsed.host;
    if (host && host !== 'register') return null;
    const location = (parsed.searchParams.get('location') ?? '').trim().toLowerCase();
    const api = (parsed.searchParams.get('api') ?? '').trim().replace(/\/$/, '');
    if (!location && !api) return null;
    if (api && !/^https?:\/\/[^/\s]+(?::\d+)?(\/backend)?$/i.test(api)) return null;
    return { location, api };
  } catch {
    return null;
  }
}

async function request<T>(base: string, path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  const method = (init?.method ?? 'GET').toUpperCase();
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (method !== 'GET' && method !== 'HEAD') headers.set('X-Viman-Request', '1');
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, { ...init, headers });
  } catch {
    throw new Error('VIMAN could not be reached. Check the address. The phone can be on any network that can open that address.');
  }
  const text = await response.text();
  let data: { message?: string } = {};
  if (text) {
    try {
      data = JSON.parse(text) as { message?: string };
    } catch {
      data = {};
    }
  }
  if (!response.ok) throw new Error(data.message || 'Something went wrong.');
  return data as T;
}

function countryForDial(dial: string) {
  return DIAL_COUNTRIES.find((row) => row.dial === dial) ?? DIAL_COUNTRIES[0];
}

function nationalOk(dial: string, national: string) {
  const country = countryForDial(dial);
  if (!/^\d+$/.test(national)) return false;
  if (national.length < country.minLen || national.length > country.maxLen) return false;
  if (dial === '91') return /^[6-9]\d{9}$/.test(national);
  return true;
}

function parsePhone(raw: string): { dial: string; national: string } | null {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (/^[6-9]\d{9}$/.test(digits) && digits.length === 10) return { dial: '91', national: digits };
  for (const country of BY_DIAL) {
    if (!digits.startsWith(country.dial)) continue;
    const national = digits.slice(country.dial.length);
    if (!nationalOk(country.dial, national)) continue;
    return { dial: country.dial, national };
  }
  return null;
}

function splitPhone(raw: string): { dial: string; national: string } {
  const parts = parsePhone(raw);
  if (parts) return parts;
  const digits = raw.replace(/\D/g, '');
  if (raw.trim().startsWith('+')) {
    for (const country of BY_DIAL) {
      if (digits.startsWith(country.dial)) {
        return { dial: country.dial, national: digits.slice(country.dial.length) };
      }
    }
  }
  return {
    dial: DEFAULT_DIAL,
    national: digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits,
  };
}

function composeMobile(dial: string, nationalRaw: string) {
  const national = nationalRaw.replace(/\D/g, '');
  if (!national) return '';
  if (dial === '91') return national;
  return `+${dial}${national}`;
}

function normalizeMobile(value: string) {
  const parts = parsePhone(value);
  if (!parts) return '';
  if (parts.dial === '91') return parts.national;
  return `+${parts.dial}${parts.national}`;
}

function validMobile(value: string) {
  return normalizeMobile(value) !== '';
}

function PhoneInput({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const { dial, national } = splitPhone(value);
  const country = countryForDial(dial);
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.phoneRow}>
      <Pressable style={styles.phoneDialBtn} onPress={() => setOpen(true)}>
        <Text style={styles.phoneDial}>+{dial} ▾</Text>
      </Pressable>
      <TextInput
        value={national}
        onChangeText={(text) => onChange(composeMobile(dial, text))}
        keyboardType="number-pad"
        maxLength={country.maxLen}
        placeholder={`${country.minLen}${country.minLen === country.maxLen ? '' : `–${country.maxLen}`} digits`}
        style={[styles.input, styles.phoneInput]}
      />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setOpen(false)}>
          <View style={styles.modalCard}>
            <Text style={styles.groupTitle}>Country code</Text>
            <ScrollView style={styles.modalList}>
              {DIAL_COUNTRIES.map((row) => (
                <Pressable
                  key={row.code}
                  style={styles.modalRow}
                  onPress={() => {
                    onChange(composeMobile(row.dial, national.slice(0, row.maxLen)));
                    setOpen(false);
                  }}
                >
                  <Text style={styles.choiceText}>
                    {row.label} (+{row.dial})
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

function todayInput() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function nowTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/** Every ID goes on its own printed page. */
function visitorIdsHtml(items: PassItem[]) {
  const pages = items
    .map(({ pass, photo }, index) => {
      const picture = photo
        ? `<img src="${photo}" alt="" style="width:140px;height:140px;object-fit:cover;margin-top:12px" />`
        : '';
      const breakBefore = index > 0 ? 'page-break-before:always;break-before:page;' : '';
      const row = (label: string, value: string) =>
        `<tr><td style="color:#6e675f;padding:4px 16px 4px 0">${label}</td><td style="padding:4px 0">${escapeHtml(value)}</td></tr>`;
      return `<section style="${breakBefore}text-align:center">
    <img src="${LOGO_DATA_URL}" alt="Refex One" style="height:36px;width:auto" />
    <p style="letter-spacing:0.12em;font-weight:700;margin:10px 0 0">VISITOR PASS</p>
    ${picture}
    <h1 style="font-size:22px;margin:12px 0 4px">${escapeHtml(pass.name.toUpperCase())}</h1>
    <p style="margin:0;font-weight:600">Visitor ID: ${escapeHtml(pass.registrationNo)}</p>
    <h3 style="text-align:left;margin:16px 0 4px">Visitor Details</h3>
    <table style="text-align:left;border-collapse:collapse;width:100%">
      ${row('Company', pass.company)}
      ${row('Mobile', formatMobile(pass.mobile))}
      ${row('Purpose', pass.purpose)}
      ${row('Host', pass.hostName)}
      ${row('Department', pass.departmentName || '-')}
      ${row('Date', formatDay(pass.visitDate))}
    </table>
  </section>`;
    })
    .join('\n');
  return `<!DOCTYPE html>
<html>
  <body style="font-family:sans-serif;color:#1e1a16;margin:24px">
  ${pages}
  </body>
</html>`;
}

type Capture = { dataUrl: string; error: string; geo: PhotoGeo | null };

/** Opens the front camera and returns the photograph plus GPS at capture time. */
async function captureFace(): Promise<Capture> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return { dataUrl: '', error: 'Allow the camera to take a photograph.', geo: null };
  const locationPermission = await Location.requestForegroundPermissionsAsync();
  if (!locationPermission.granted) {
    return {
      dataUrl: '',
      error: 'Allow location access so the photograph can store latitude and longitude.',
      geo: null,
    };
  }
  let geo: PhotoGeo | null = null;
  try {
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    geo = { latitude: position.coords.latitude, longitude: position.coords.longitude };
  } catch {
    return {
      dataUrl: '',
      error: 'Location could not be read for this photograph. Try again with GPS on.',
      geo: null,
    };
  }
  const shot = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    cameraType: ImagePicker.CameraType.front,
    quality: 0.4,
    base64: true,
  });
  const asset = shot.canceled ? undefined : shot.assets[0];
  if (!asset?.base64) return { dataUrl: '', error: '', geo: null };
  const dataUrl = `data:image/jpeg;base64,${asset.base64}`;
  if (dataUrl.length > 2_000_000) return { dataUrl: '', error: 'The photograph is too large.', geo: null };
  return { dataUrl, error: '', geo };
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 11-Dec-2026 */
function formatDay(value: string) {
  const [year, month, date] = value.split('-').map(Number);
  if (!year || !month || !date) return value;
  return `${String(date).padStart(2, '0')}-${MONTHS[month - 1]}-${year}`;
}

function formatMobile(value: string) {
  const parts = parsePhone(value);
  if (!parts) return value;
  if (parts.dial === '91' && parts.national.length === 10) {
    return `+91 ${parts.national.slice(0, 5)} ${parts.national.slice(5)}`;
  }
  return `+${parts.dial} ${parts.national}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f3f0e8' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f3f0e8' },
  pad: { padding: 20, paddingBottom: 48 },
  logo: { width: 190, height: 36, marginBottom: 16, alignSelf: 'flex-start' },
  cardLogo: { width: 150, height: 28, alignSelf: 'flex-start' },
  group: { marginTop: 18, padding: 12, borderWidth: 1, borderColor: '#e3dcd0', borderRadius: 6, backgroundColor: '#faf7f0' },
  groupTitle: { fontSize: 16, fontWeight: '600', color: '#1e1a16' },
  member: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#e3dcd0' },
  memberTitle: { fontWeight: '600', color: '#1e1a16' },
  title: { fontSize: 22, fontWeight: '600', color: '#1e1a16' },
  lede: { color: '#6e675f', marginTop: 6, marginBottom: 8, lineHeight: 20 },
  label: { marginTop: 14, marginBottom: 6, color: '#1e1a16' },
  input: {
    backgroundColor: '#fffcf8',
    borderWidth: 1,
    borderColor: '#e3dcd0',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#1e1a16',
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderWidth: 1,
    borderColor: '#e3dcd0',
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#fffcf8',
  },
  phoneDialBtn: {
    minWidth: 72,
    justifyContent: 'center',
    paddingHorizontal: 8,
    backgroundColor: '#f3efe6',
    borderRightWidth: 1,
    borderRightColor: '#e3dcd0',
  },
  phoneDial: {
    color: '#1e1a16',
    fontWeight: '600',
    textAlign: 'center',
  },
  phoneInput: {
    flex: 1,
    borderWidth: 0,
    borderRadius: 0,
    backgroundColor: 'transparent',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    maxHeight: '70%',
    backgroundColor: '#fffcf8',
    borderRadius: 10,
    padding: 14,
  },
  modalList: { marginTop: 8 },
  modalRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e3dcd0',
  },
  error: { color: '#8e2f2f', marginTop: 6 },
  hint: { color: '#6e675f', marginTop: 6 },
  disabled: { opacity: 0.5 },
  consentBox: {
    marginTop: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e3dcd0',
    borderRadius: 6,
    backgroundColor: '#fffcf8',
  },
  consentTitle: { fontSize: 16, fontWeight: '600', color: '#1e1a16', marginBottom: 8 },
  consentCopy: { color: '#1e1a16', marginBottom: 10, lineHeight: 20 },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderColor: '#9c4221',
    borderRadius: 4,
    marginTop: 2,
  },
  checkboxOn: { backgroundColor: '#9c4221' },
  consentCheck: { flex: 1, color: '#1e1a16', lineHeight: 20 },
  link: { color: '#9c4221', marginTop: 8 },
  primary: { backgroundColor: '#9c4221', borderRadius: 6, padding: 14, marginTop: 20, alignItems: 'center' },
  primaryText: { color: '#fffcf8', fontWeight: '600' },
  secondary: {
    borderWidth: 1,
    borderColor: '#e3dcd0',
    backgroundColor: '#fffcf8',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryText: { color: '#1e1a16' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  grow: { flex: 1 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderWidth: 1, borderColor: '#e3dcd0', backgroundColor: '#fffcf8', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8 },
  choiceOn: { backgroundColor: '#9c4221', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8 },
  choiceText: { color: '#1e1a16' },
  choiceOnText: { color: '#fffcf8' },
  host: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#e3dcd0' },
  photo: { width: 160, height: 160, borderRadius: 6, marginTop: 8, backgroundColor: '#1e1a16' },
  card: { backgroundColor: '#fffcf8', borderWidth: 1, borderColor: '#e3dcd0', borderRadius: 6, padding: 16, marginTop: 16 },
  cardTitle: { marginTop: 10, fontWeight: '700', letterSpacing: 2, color: '#1e1a16' },
  cardName: { fontSize: 20, fontWeight: '600', marginTop: 12, color: '#1e1a16' },
  cardId: { marginTop: 4, fontWeight: '600', color: '#1e1a16' },
  cardSection: { marginTop: 14, fontWeight: '600', color: '#1e1a16' },
  line: { marginTop: 6, color: '#1e1a16' },
  qr: { width: 180, height: 180, marginTop: 12 },
  again: { marginTop: 12 },
});

