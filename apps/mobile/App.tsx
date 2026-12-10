import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import { ReactNode, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

const STORAGE_KEY = 'viman.apiBase';
const SUGGESTED = 'http://10.5.7.225:4000';

type Purpose = { id: string; name: string; isOther: boolean };
type Host = { id: string; employeeCode: string; name: string; departmentName: string };
type Pass = {
  registrationNo: string;
  name: string;
  company: string;
  hostName: string;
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

export default function App() {
  const [ready, setReady] = useState(false);
  const [base, setBase] = useState('');
  const [screen, setScreen] = useState<'server' | 'form' | 'pass'>('server');
  const [pass, setPass] = useState<Pass | null>(null);
  const [passPhoto, setPassPhoto] = useState('');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved) {
          setBase(saved);
          setScreen('form');
        } else {
          setBase(SUGGESTED);
        }
      })
      .finally(() => setReady(true));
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
          onPass={(next, taken) => {
            setPass(next);
            setPassPhoto(taken);
            setScreen('pass');
          }}
          onChangeServer={() => setScreen('server')}
        />
      ) : null}
      {screen === 'pass' && pass ? (
        <PassScreen
          pass={pass}
          photo={passPhoto}
          onAgain={() => {
            setPass(null);
            setPassPhoto('');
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
    if (!/^https?:\/\/[^/\s]+(?::\d+)?(\/backend)?$/.test(next)) {
      setError('Enter the VIMAN address, such as http://10.5.7.225:4000');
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
      <Text style={styles.brand}>Viman</Text>
      <Text style={styles.title}>Connect to the desk</Text>
      <Text style={styles.lede}>
        Enter the VIMAN address. On the company network use http://10.5.7.225:4000. From any other internet connection, use the public address of this server.
      </Text>
      <Text style={styles.label}>Desk address</Text>
      <TextInput
        value={value}
        onChangeText={setValue}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
        placeholder="http://10.5.7.225:4000"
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
  onPass,
  onChangeServer,
}: {
  base: string;
  onPass: (pass: Pass, photo: string) => void;
  onChangeServer: () => void;
}) {
  const [purposes, setPurposes] = useState<Purpose[]>([]);
  const [form, setForm] = useState<FormState>({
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
  });
  const [hostQuery, setHostQuery] = useState('');
  const [hosts, setHosts] = useState<Host[]>([]);
  const [photo, setPhoto] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request<{ purposes: Purpose[] }>(base, '/public/purposes')
      .then((data) => setPurposes(data.purposes))
      .catch((err: unknown) => setFormError(err instanceof Error ? err.message : 'The form could not be loaded.'));
  }, [base]);

  const purpose = purposes.find((item) => item.id === form.purposeId);

  function setField(key: keyof FormState, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function takePhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setErrors((current) => ({ ...current, photo: 'Allow the camera to take a photograph.' }));
      return;
    }
    const shot = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      cameraType: ImagePicker.CameraType.front,
      quality: 0.4,
      base64: true,
    });
    const asset = shot.canceled ? undefined : shot.assets[0];
    if (!asset?.base64) return;
    const dataUrl = `data:image/jpeg;base64,${asset.base64}`;
    if (dataUrl.length > 2_000_000) {
      setErrors((current) => ({ ...current, photo: 'The photograph is too large.' }));
      return;
    }
    setPhoto(dataUrl);
    setErrors((current) => ({ ...current, photo: '' }));
  }

  useEffect(() => {
    const query = hostQuery.trim();
    if (query.length < 2 || (form.hostEmployeeId && query === form.hostName)) {
      setHosts([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      request<{ hosts: Host[] }>(base, `/public/hosts?q=${encodeURIComponent(query)}`)
        .then((data) => {
          if (cancelled) return;
          setHosts(data.hosts);
          setErrors((current) => ({ ...current, host: data.hosts.length ? '' : 'No active host matches.' }));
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
  }, [base, hostQuery, form.hostEmployeeId, form.hostName]);

  async function submit() {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = 'Enter the visitor name.';
    if (!validMobile(form.mobile)) next.mobile = 'Enter a valid mobile number.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid email.';
    if (!form.company.trim()) next.company = 'Enter the company.';
    if (!form.purposeId) next.purposeId = 'Choose a purpose.';
    if (purpose?.isOther && form.customPurpose.trim().length < 2) next.customPurpose = 'Enter the purpose.';
    if (!form.hostEmployeeId) next.host = 'Choose a host.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.visitDate)) next.visitDate = 'Enter the visit date as YYYY-MM-DD.';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.arrivalTime)) next.arrivalTime = 'Enter the arrival time as HH:MM.';
    if (!form.visitorCount || Number(form.visitorCount) < 1) next.visitorCount = 'Enter the number of visitors.';
    if (!photo) next.photo = 'Take a photograph.';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const result = await request<{ pass: Pass | null }>(base, '/public/registrations', {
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
          photo,
        }),
      });
      if (!result.pass) {
        setFormError('The registration was saved. Ask reception for the pass.');
        return;
      }
      onPass(result.pass, photo);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.pad} keyboardShouldPersistTaps="handled">
        <Text style={styles.brand}>Viman</Text>
        <Text style={styles.title}>Register your visit</Text>
        <Pressable onPress={onChangeServer}>
          <Text style={styles.link}>Change desk address</Text>
        </Pressable>
        {formError ? <Text style={styles.error}>{formError}</Text> : null}
        <Field label="Visitor name" error={errors.name}>
          <TextInput value={form.name} onChangeText={(value) => setField('name', value)} style={styles.input} />
        </Field>
        <Field label="Mobile number" error={errors.mobile}>
          <TextInput
            value={form.mobile}
            onChangeText={(value) => setField('mobile', value)}
            keyboardType="phone-pad"
            style={styles.input}
          />
        </Field>
        <Field label="Email" error={errors.email}>
          <TextInput
            value={form.email}
            onChangeText={(value) => setField('email', value)}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />
        </Field>
        <Field label="Company" error={errors.company}>
          <TextInput value={form.company} onChangeText={(value) => setField('company', value)} style={styles.input} />
        </Field>
        <Text style={styles.label}>Photograph</Text>
        {photo ? <Image source={{ uri: photo }} style={styles.photo} /> : <Text style={styles.hint}>A photograph is required.</Text>}
        <View style={styles.row}>
          <Pressable style={styles.secondary} onPress={takePhoto}>
            <Text style={styles.secondaryText}>{photo ? 'Retake photograph' : 'Take photograph'}</Text>
          </Pressable>
          {photo ? (
            <Pressable
              style={styles.secondary}
              onPress={() => {
                setPhoto('');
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
          placeholder="Name or code"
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
            onChangeText={(value) => setField('visitorCount', value)}
            keyboardType="number-pad"
            style={styles.input}
          />
        </Field>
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
        <Pressable style={styles.primary} onPress={submit} disabled={busy}>
          <Text style={styles.primaryText}>{busy ? 'Saving…' : 'Save registration'}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function PassScreen({ pass, photo, onAgain }: { pass: Pass; photo: string; onAgain: () => void }) {
  const [printError, setPrintError] = useState('');
  const [printing, setPrinting] = useState(false);

  async function printId() {
    setPrintError('');
    setPrinting(true);
    try {
      await Print.printAsync({ html: visitorIdHtml(pass, photo) });
    } catch {
      setPrintError('This phone could not open printing.');
    } finally {
      setPrinting(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.brand}>Viman</Text>
      <Text style={styles.title}>Visitor ID</Text>
      <Text style={styles.lede}>Print this ID, or show it at reception.</Text>
      <View style={styles.card}>
        <Text style={styles.hint}>{pass.locationName}</Text>
        {photo ? <Image source={{ uri: photo }} style={styles.photo} /> : null}
        <Text style={styles.cardName}>{pass.name}</Text>
        <Text>{pass.company}</Text>
        <Text style={styles.line}>Registration {pass.registrationNo}</Text>
        <Text style={styles.line}>Host {pass.hostName}</Text>
        <Text style={styles.line}>Purpose {pass.purpose}</Text>
        <Text style={styles.line}>Visit date {pass.visitDate}</Text>
        <Text style={styles.line}>Valid until {formatInstant(pass.validUntil)}</Text>
        <Image source={{ uri: pass.qrDataUrl }} style={styles.qr} />
      </View>
      {printError ? <Text style={styles.error}>{printError}</Text> : null}
      <Pressable style={styles.primary} onPress={printId} disabled={printing}>
        <Text style={styles.primaryText}>{printing ? 'Opening print…' : 'Print visitor ID'}</Text>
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

function validMobile(value: string) {
  const digits = value.replace(/\D/g, '');
  const mobile = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(mobile);
}

function todayInput() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function nowTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function visitorIdHtml(pass: Pass, photo: string) {
  const picture = photo
    ? `<img src="${photo}" alt="" style="width:140px;height:140px;object-fit:cover;display:block;margin-top:12px" />`
    : '';
  return `<!DOCTYPE html>
<html>
  <body style="font-family:sans-serif;color:#1e1a16;margin:24px">
    <p style="letter-spacing:0.04em;font-size:13px">VISITOR ID</p>
    <p style="color:#6e675f">${escapeHtml(pass.locationName)}</p>
    ${picture}
    <h1 style="font-size:22px;margin:12px 0 4px">${escapeHtml(pass.name)}</h1>
    <p style="margin:0">${escapeHtml(pass.company)}</p>
    <p>Registration ${escapeHtml(pass.registrationNo)}</p>
    <p>Host ${escapeHtml(pass.hostName)}</p>
    <p>Purpose ${escapeHtml(pass.purpose)}</p>
    <p>Visit date ${escapeHtml(pass.visitDate)}</p>
    <p>Valid until ${escapeHtml(formatInstant(pass.validUntil))}</p>
    <img src="${pass.qrDataUrl}" alt="" style="width:180px;height:180px" />
  </body>
</html>`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInstant(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f3f0e8' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f3f0e8' },
  pad: { padding: 20, paddingBottom: 48 },
  brand: { fontSize: 15, fontWeight: '600', marginBottom: 16, color: '#1e1a16' },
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
  error: { color: '#8e2f2f', marginTop: 6 },
  hint: { color: '#6e675f', marginTop: 6 },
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
  cardName: { fontSize: 20, fontWeight: '600', marginTop: 12, color: '#1e1a16' },
  line: { marginTop: 6, color: '#1e1a16' },
  qr: { width: 180, height: 180, marginTop: 12 },
  again: { marginTop: 12 },
});

