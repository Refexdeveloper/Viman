'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Dialog } from '../../../components/dialog';
import { useStaff } from '../../../components/staff';
import { ApiError, api } from '../../../lib/api';

type Integrations = {
  adrenalin: {
    baseUrl: string;
    companyId: string;
    usernameSet: boolean;
    passwordSet: boolean;
    sync: { implemented: boolean; reason: string };
  };
  sms: {
    baseUrl: string;
    senderId: string;
    templateId: string;
    sendPath: string;
    usernameSet: boolean;
    passwordSet: boolean;
    apiKeySet: boolean;
    clientIdSet: boolean;
  };
  email: {
    host: string;
    port: string;
    from: string;
    frontDesk: string;
    userSet: boolean;
    passwordSet: boolean;
  };
};

type TextFields = {
  adrenalinBaseUrl: string;
  adrenalinCompanyId: string;
  smsBaseUrl: string;
  smsSenderId: string;
  smsTemplateId: string;
  smtpHost: string;
  smtpPort: string;
  smtpFrom: string;
  smtpFrontDesk: string;
};

const EMPTY_TEXT: TextFields = {
  adrenalinBaseUrl: '',
  adrenalinCompanyId: '',
  smsBaseUrl: '',
  smsSenderId: '',
  smsTemplateId: '',
  smtpHost: '',
  smtpPort: '',
  smtpFrom: '',
  smtpFrontDesk: '',
};

function textFrom(data: Integrations): TextFields {
  return {
    adrenalinBaseUrl: data.adrenalin.baseUrl,
    adrenalinCompanyId: data.adrenalin.companyId,
    smsBaseUrl: data.sms.baseUrl,
    smsSenderId: data.sms.senderId,
    smsTemplateId: data.sms.templateId,
    smtpHost: data.email.host,
    smtpPort: data.email.port,
    smtpFrom: data.email.from,
    smtpFrontDesk: data.email.frontDesk,
  };
}

function SecretFlag({ set }: { set: boolean }) {
  return (
    <span className="status">
      <span className={set ? 'dot active' : 'dot inactive'} />
      {set ? 'Set' : 'Not set'}
    </span>
  );
}

function urlProblem(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'Use an http or https URL.';
    if (url.username || url.password || url.search || url.hash) return 'Remove any password or query string from the URL.';
    return '';
  } catch {
    return 'Use an http or https URL.';
  }
}

type SecuritySettings = {
  idProofViewDecrypted: boolean;
  encryptionConfigured: boolean;
  lastMigration: { ok: boolean; at: string; message: string } | null;
};

function isSuperAdminRole(role: string) {
  return role
    .split(',')
    .map((part) => part.trim())
    .includes('Super Administrator');
}

export default function SettingsPage() {
  const me = useStaff();
  const canView = me.user.permissions.includes('settings.view');
  const canUpdate = me.user.permissions.includes('settings.update');
  const isSuperAdmin = isSuperAdminRole(me.user.role);
  const [data, setData] = useState<Integrations | null>(null);
  const [security, setSecurity] = useState<SecuritySettings | null>(null);
  const [saved, setSaved] = useState<TextFields>(EMPTY_TEXT);
  const [text, setText] = useState<TextFields>(EMPTY_TEXT);
  const [adrenalinUsername, setAdrenalinUsername] = useState('');
  const [adrenalinPassword, setAdrenalinPassword] = useState('');
  const [smsUsername, setSmsUsername] = useState('');
  const [smsPassword, setSmsPassword] = useState('');
  const [smsApiKey, setSmsApiKey] = useState('');
  const [smsClientId, setSmsClientId] = useState('');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testNotice, setTestNotice] = useState('');
  const [testError, setTestError] = useState('');
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityNotice, setSecurityNotice] = useState('');
  const [securityError, setSecurityError] = useState('');
  const [migrateConfirming, setMigrateConfirming] = useState(false);
  const [migrateBusy, setMigrateBusy] = useState(false);

  useEffect(() => {
    if (!canView) return;
    Promise.all([
      api<Integrations>('/settings/integrations'),
      api<SecuritySettings>('/settings/security'),
    ])
      .then(([next, sec]) => {
        setData(next);
        setSecurity(sec);
        const fields = textFrom(next);
        setSaved(fields);
        setText(fields);
      })
      .catch((err: unknown) => {
        setError(err instanceof ApiError ? err.message : 'Something went wrong.');
      });
  }, [canView]);

  async function toggleIdProofView(enabled: boolean) {
    setSecurityBusy(true);
    setSecurityNotice('');
    setSecurityError('');
    try {
      const next = await api<SecuritySettings>('/settings/id-proof-view', {
        method: 'PUT',
        body: JSON.stringify({ enabled }),
      });
      setSecurity(next);
      setSecurityNotice(
        enabled
          ? 'Decrypted ID proof details are visible to staff with visitor access.'
          : 'ID proof details stay masked for everyone.',
      );
    } catch (err) {
      setSecurityError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSecurityBusy(false);
    }
  }

  async function runMigrations() {
    setMigrateBusy(true);
    setSecurityNotice('');
    setSecurityError('');
    try {
      const result = await api<{ ok: boolean; at: string; message: string; security: SecuritySettings }>(
        '/settings/migrations/deploy',
        { method: 'POST', body: JSON.stringify({}) },
      );
      setSecurity(result.security);
      setSecurityNotice(result.message || 'Migrations finished.');
      setMigrateConfirming(false);
    } catch (err) {
      setSecurityError(err instanceof ApiError ? err.message : 'Something went wrong.');
      setMigrateConfirming(false);
      try {
        const sec = await api<SecuritySettings>('/settings/security');
        setSecurity(sec);
      } catch {
        /* keep prior */
      }
    } finally {
      setMigrateBusy(false);
    }
  }

  function apply(next: Integrations) {
    const fields = textFrom(next);
    setData(next);
    setSaved(fields);
    setText(fields);
    setAdrenalinUsername('');
    setAdrenalinPassword('');
    setSmsUsername('');
    setSmsPassword('');
    setSmsApiKey('');
    setSmsClientId('');
    setSmtpUser('');
    setSmtpPassword('');
  }

  const textDirty = (Object.keys(saved) as (keyof TextFields)[]).some((key) => text[key] !== saved[key]);
  const secretDirty = Boolean(
    adrenalinUsername ||
      adrenalinPassword ||
      smsUsername ||
      smsPassword ||
      smsApiKey ||
      smsClientId ||
      smtpUser ||
      smtpPassword,
  );
  const dirty = textDirty || secretDirty;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    const employeeUrl = urlProblem(text.adrenalinBaseUrl);
    const smsUrl = urlProblem(text.smsBaseUrl);
    if (employeeUrl) next.adrenalinBaseUrl = employeeUrl;
    if (smsUrl) next.smsBaseUrl = smsUrl;
    if (text.smtpPort.trim() && !/^\d+$/.test(text.smtpPort.trim())) next.smtpPort = 'Enter a port number.';
    if (text.smtpFrom.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.smtpFrom.trim())) {
      next.smtpFrom = 'Enter a valid from address.';
    }
    if (text.smtpFrontDesk.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.smtpFrontDesk.trim())) {
      next.smtpFrontDesk = 'Enter a valid Front Desk address.';
    }
    setFieldErrors(next);
    setFormError('');
    if (Object.keys(next).length || !dirty) return;
    setConfirming(true);
  }

  async function sendTest() {
    setTesting(true);
    setTestNotice('');
    setTestError('');
    try {
      const result = await api<{ sentTo: string }>('/settings/integrations/test-email', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setTestNotice('Test email sent to ' + result.sentTo + '. Check that inbox.');
    } catch (err) {
      setTestError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setTesting(false);
    }
  }

  async function save() {
    setSaving(true);
    setFormError('');
    const body: Record<string, string> = { ...text };
    if (adrenalinUsername) body.adrenalinUsername = adrenalinUsername;
    if (adrenalinPassword) body.adrenalinPassword = adrenalinPassword;
    if (smsUsername) body.smsUsername = smsUsername;
    if (smsPassword) body.smsPassword = smsPassword;
    if (smsApiKey) body.smsApiKey = smsApiKey;
    if (smsClientId) body.smsClientId = smsClientId;
    if (smtpUser) body.smtpUser = smtpUser;
    if (smtpPassword) body.smtpPassword = smtpPassword;
    try {
      const next = await api<Integrations>('/settings/integrations', {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      apply(next);
      setConfirming(false);
    } catch (err) {
      setConfirming(false);
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  if (!canView) return <p>You do not have access to this page.</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="lede">Employee master, SMS, and email are stored in the server environment.</p>
        </div>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {!data && !error ? <p>Loading…</p> : null}
      {isSuperAdmin && security ? (
        <div className="settings-stack" style={{ marginBottom: '1.5rem' }}>
          <section className="panel panel-pad">
            <h2>ID proof privacy</h2>
            <p className="hint">
              Proof numbers and OCR names are encrypted at rest when ID_PROOF_ENCRYPTION_KEY is set.
              {security.encryptionConfigured ? ' Encryption key is configured.' : ' Encryption key is not set yet.'}
            </p>
            <label className="field" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <input
                type="checkbox"
                checked={security.idProofViewDecrypted}
                disabled={securityBusy}
                onChange={(event) => toggleIdProofView(event.target.checked)}
              />
              <span>Show decrypted ID proof details</span>
            </label>
            <p className="hint">
              Off (safer): everyone sees masked proof fields. On: staff with visitor access can see full decrypted
              number and proof name from the API.
            </p>
            <h2 style={{ marginTop: '1.5rem' }}>Database</h2>
            <p className="hint">
              Applies pending Prisma migrations against the server DATABASE_URL. Does not show credentials. Prefer
              running this during a quiet window.
            </p>
            {security.lastMigration ? (
              <p className="hint">
                Last run: {new Date(security.lastMigration.at).toLocaleString()} —{' '}
                {security.lastMigration.ok ? 'success' : 'failed'}
                {security.lastMigration.message ? ` (${security.lastMigration.message})` : ''}
              </p>
            ) : (
              <p className="hint">No migration run recorded yet from this screen.</p>
            )}
            <div className="actions">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={migrateBusy || securityBusy}
                onClick={() => setMigrateConfirming(true)}
              >
                {migrateBusy ? 'Running…' : 'Run pending database migrations'}
              </button>
            </div>
            {securityNotice ? <p className="hint">{securityNotice}</p> : null}
            {securityError ? <p className="form-error">{securityError}</p> : null}
          </section>
        </div>
      ) : null}
      {data ? (
        <form className="settings-stack" onSubmit={onSubmit} noValidate>
          {formError ? <p className="form-error">{formError}</p> : null}
          <section className="panel panel-pad">
            <h2>Employee master</h2>
            <label className="field">
              <span>Base URL</span>
              <input
                value={text.adrenalinBaseUrl}
                disabled={!canUpdate || saving}
                onChange={(event) => setText({ ...text, adrenalinBaseUrl: event.target.value })}
              />
              {fieldErrors.adrenalinBaseUrl ? <span className="field-error">{fieldErrors.adrenalinBaseUrl}</span> : null}
            </label>
            <label className="field">
              <span>Company ID</span>
              <input
                value={text.adrenalinCompanyId}
                disabled={!canUpdate || saving}
                onChange={(event) => setText({ ...text, adrenalinCompanyId: event.target.value })}
              />
            </label>
            <label className="field">
              <span>
                Username <SecretFlag set={data.adrenalin.usernameSet} />
              </span>
              {canUpdate ? (
                <input
                  type="password"
                  autoComplete="off"
                  value={adrenalinUsername}
                  disabled={saving}
                  placeholder="Leave blank to keep the current username"
                  onChange={(event) => setAdrenalinUsername(event.target.value)}
                />
              ) : null}
            </label>
            <label className="field">
              <span>
                Password <SecretFlag set={data.adrenalin.passwordSet} />
              </span>
              {canUpdate ? (
                <input
                  type="password"
                  autoComplete="new-password"
                  value={adrenalinPassword}
                  disabled={saving}
                  placeholder="Leave blank to keep the current password"
                  onChange={(event) => setAdrenalinPassword(event.target.value)}
                />
              ) : null}
            </label>
            <p className="hint">{data.adrenalin.sync.reason}</p>
          </section>
          <section className="panel panel-pad">
            <h2>SMS</h2>
            <label className="field">
              <span>Base URL</span>
              <input
                value={text.smsBaseUrl}
                disabled={!canUpdate || saving}
                onChange={(event) => setText({ ...text, smsBaseUrl: event.target.value })}
              />
              {fieldErrors.smsBaseUrl ? <span className="field-error">{fieldErrors.smsBaseUrl}</span> : null}
            </label>
            <label className="field">
              <span>Sender ID</span>
              <input
                value={text.smsSenderId}
                disabled={!canUpdate || saving}
                onChange={(event) => setText({ ...text, smsSenderId: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Template ID</span>
              <input
                value={text.smsTemplateId}
                disabled={!canUpdate || saving}
                onChange={(event) => setText({ ...text, smsTemplateId: event.target.value })}
              />
            </label>
            <p className="hint">Send path {data.sms.sendPath}</p>
            <label className="field">
              <span>
                Username <SecretFlag set={data.sms.usernameSet} />
              </span>
              {canUpdate ? (
                <input
                  type="password"
                  autoComplete="off"
                  value={smsUsername}
                  disabled={saving}
                  placeholder="Leave blank to keep the current username"
                  onChange={(event) => setSmsUsername(event.target.value)}
                />
              ) : null}
            </label>
            <label className="field">
              <span>
                Password <SecretFlag set={data.sms.passwordSet} />
              </span>
              {canUpdate ? (
                <input
                  type="password"
                  autoComplete="new-password"
                  value={smsPassword}
                  disabled={saving}
                  placeholder="Leave blank to keep the current password"
                  onChange={(event) => setSmsPassword(event.target.value)}
                />
              ) : null}
            </label>
            <label className="field">
              <span>
                API key <SecretFlag set={data.sms.apiKeySet} />
              </span>
              {canUpdate ? (
                <input
                  type="password"
                  autoComplete="off"
                  value={smsApiKey}
                  disabled={saving}
                  placeholder="Leave blank to keep the current API key"
                  onChange={(event) => setSmsApiKey(event.target.value)}
                />
              ) : null}
            </label>
            <label className="field">
              <span>
                Client ID <SecretFlag set={data.sms.clientIdSet} />
              </span>
              {canUpdate ? (
                <input
                  type="password"
                  autoComplete="off"
                  value={smsClientId}
                  disabled={saving}
                  placeholder="Leave blank to keep the current client ID"
                  onChange={(event) => setSmsClientId(event.target.value)}
                />
              ) : null}
            </label>
          </section>
          <section className="panel panel-pad">
            <h2>Email</h2>
            <label className="field">
              <span>Host</span>
              <input
                value={text.smtpHost}
                disabled={!canUpdate || saving}
                onChange={(event) => setText({ ...text, smtpHost: event.target.value })}
              />
            </label>
            <label className="field">
              <span>Port</span>
              <input
                value={text.smtpPort}
                disabled={!canUpdate || saving}
                onChange={(event) => setText({ ...text, smtpPort: event.target.value })}
              />
              {fieldErrors.smtpPort ? <span className="field-error">{fieldErrors.smtpPort}</span> : null}
            </label>
            <label className="field">
              <span>From</span>
              <input
                value={text.smtpFrom}
                disabled={!canUpdate || saving}
                onChange={(event) => setText({ ...text, smtpFrom: event.target.value })}
              />
              {fieldErrors.smtpFrom ? <span className="field-error">{fieldErrors.smtpFrom}</span> : null}
            </label>
            <label className="field">
              <span>Front Desk address</span>
              <input
                value={text.smtpFrontDesk}
                disabled={!canUpdate || saving}
                placeholder="Receives a copy of every new registration"
                onChange={(event) => setText({ ...text, smtpFrontDesk: event.target.value })}
              />
              {fieldErrors.smtpFrontDesk ? <span className="field-error">{fieldErrors.smtpFrontDesk}</span> : null}
            </label>
            <label className="field">
              <span>
                Username <SecretFlag set={data.email.userSet} />
              </span>
              {canUpdate ? (
                <input
                  type="password"
                  autoComplete="off"
                  value={smtpUser}
                  disabled={saving}
                  placeholder="Leave blank to keep the current username"
                  onChange={(event) => setSmtpUser(event.target.value)}
                />
              ) : null}
            </label>
            <label className="field">
              <span>
                Password <SecretFlag set={data.email.passwordSet} />
              </span>
              {canUpdate ? (
                <input
                  type="password"
                  autoComplete="new-password"
                  value={smtpPassword}
                  disabled={saving}
                  placeholder="Leave blank to keep the current password"
                  onChange={(event) => setSmtpPassword(event.target.value)}
                />
              ) : null}
            </label>
            {canUpdate ? (
              <div className="actions">
                <button className="btn btn-secondary" type="button" disabled={testing || dirty} onClick={sendTest}>
                  {testing ? 'Sending…' : 'Send test email'}
                </button>
              </div>
            ) : null}
            {dirty ? <p className="hint">Save your changes before sending a test email.</p> : null}
            {testNotice ? <p className="hint">{testNotice}</p> : null}
            {testError ? <p className="form-error">{testError}</p> : null}
          </section>
          <p className="hint">
            Passwords and API keys are write-only. Leave them blank to keep the current value. Email settings apply as soon as they
            are saved. Restart the API after saving so SMS uses the new settings.
          </p>
          {canUpdate ? (
            <div className="actions">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={!dirty || saving}
                onClick={() => {
                  setText(saved);
                  setAdrenalinUsername('');
                  setAdrenalinPassword('');
                  setSmsUsername('');
                  setSmsPassword('');
                  setSmsApiKey('');
                  setSmsClientId('');
                  setSmtpUser('');
                  setSmtpPassword('');
                  setFieldErrors({});
                  setFormError('');
                }}
              >
                Cancel
              </button>
              <button className="btn btn-primary" type="submit" disabled={!dirty || saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          ) : null}
        </form>
      ) : null}
      {confirming ? (
        <Dialog
          title="Save"
          body="Save integration settings? Secrets you typed are stored in the server environment and are not shown again."
          confirmLabel="Save"
          busy={saving}
          onConfirm={save}
          onClose={() => {
            if (!saving) setConfirming(false);
          }}
        />
      ) : null}
      {migrateConfirming ? (
        <Dialog
          title="Apply database migrations"
          body="Run pending Prisma migrations on this server’s database? This cannot be undone from the UI. Database credentials are never shown here."
          confirmLabel="Run migrations"
          busy={migrateBusy}
          onConfirm={runMigrations}
          onClose={() => {
            if (!migrateBusy) setMigrateConfirming(false);
          }}
        />
      ) : null}
    </>
  );
}
