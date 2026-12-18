'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Dialog } from '../../../components/dialog';
import { useStaff } from '../../../components/staff';
import { ApiError, api } from '../../../lib/api';

type RoleOption = { id: string; name: string; needsLocation?: boolean };
type SiteOption = { id: string; name: string };
type UserRow = {
  id: string;
  name: string;
  email: string;
  status: 'ACTIVE' | 'INACTIVE';
  role: RoleOption | null;
  location: SiteOption | null;
};

export default function UsersPage() {
  const me = useStaff();
  const canView = me.user.permissions.includes('users.view');
  const canCreate = me.user.permissions.includes('users.create');
  const canDeactivate = me.user.permissions.includes('users.deactivate');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(canView);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState('');
  const [sites, setSites] = useState<SiteOption[]>([]);
  const [locationId, setLocationId] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<UserRow | null>(null);
  const [deactivating, setDeactivating] = useState(false);

  async function load() {
    const data = await api<{ users: UserRow[]; roles: RoleOption[]; locations: SiteOption[] }>('/users');
    setUsers(data.users);
    setRoles(data.roles);
    setSites(data.locations);
  }

  useEffect(() => {
    if (!canView) return;
    load()
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong.'))
      .finally(() => setLoading(false));
  }, [canView]);

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
    setName('');
    setEmail('');
    setPassword('');
    setRoleId('');
    setLocationId('');
    setFieldErrors({});
    setFormError('');
  }

  function openEdit(user: UserRow) {
    setEditing(user);
    setFormOpen(true);
    setName(user.name);
    setEmail(user.email);
    setPassword('');
    setRoleId(user.role?.id ?? '');
    setLocationId(user.location?.id ?? '');
    setFieldErrors({});
    setFormError('');
  }

  const roleNeedsLocation = roles.find((role) => role.id === roleId)?.needsLocation ?? false;

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Enter a name.';
    if (!email.trim()) next.email = 'Enter an email.';
    if (!editing && password.length < 8) next.password = 'Use at least 8 characters.';
    if (editing && password && password.length < 8) next.password = 'Use at least 8 characters.';
    if (!roleId) next.roleId = 'Choose a role.';
    if (roleNeedsLocation && !locationId) next.locationId = 'Choose a location for this role.';
    setFieldErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        email: email.trim(),
        roleId,
        ...(locationId ? { locationId } : {}),
        ...(password ? { password } : {}),
      };
      await api(editing ? `/users/${editing.id}` : '/users', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(editing ? body : { ...body, password }),
      });
      closeForm();
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeactivate() {
    if (!pending) return;
    setDeactivating(true);
    try {
      await api(`/users/${pending.id}/deactivate`, { method: 'POST' });
      setPending(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
      setPending(null);
    } finally {
      setDeactivating(false);
    }
  }

  if (!canView) return <p>You do not have access to this page.</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Users</h1>
          <p className="lede">People who can sign in.</p>
        </div>
        {canCreate && !formOpen ? (
          <button className="btn btn-primary" type="button" onClick={() => setFormOpen(true)}>
            Add user
          </button>
        ) : null}
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {formOpen ? (
        <form className="panel panel-pad form-panel" onSubmit={onCreate} noValidate>
          {formError ? <p className="form-error">{formError}</p> : null}
          <label className="field">
            <span>Name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} />
            {fieldErrors.name ? <span className="field-error">{fieldErrors.name}</span> : null}
          </label>
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            {fieldErrors.email ? <span className="field-error">{fieldErrors.email}</span> : null}
          </label>
          <label className="field">
            <span>{editing ? 'Password (leave blank to keep the current one)' : 'Password'}</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            {fieldErrors.password ? <span className="field-error">{fieldErrors.password}</span> : null}
          </label>
          <label className="field">
            <span>Role</span>
            <select value={roleId} onChange={(event) => setRoleId(event.target.value)}>
              <option value="">Choose a role</option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
            {fieldErrors.roleId ? <span className="field-error">{fieldErrors.roleId}</span> : null}
          </label>
          <label className="field">
            <span>{roleNeedsLocation ? 'Location' : 'Location (optional)'}</span>
            <select value={locationId} onChange={(event) => setLocationId(event.target.value)}>
              <option value="">{roleNeedsLocation ? 'Choose a location' : 'All locations'}</option>
              {sites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name}
                </option>
              ))}
            </select>
            <p className="hint">
              A person with a location only sees that location&apos;s employees, visitors, and reports.
            </p>
            {fieldErrors.locationId ? <span className="field-error">{fieldErrors.locationId}</span> : null}
          </label>
          <div className="actions" style={{ marginTop: 16 }}>
            <button className="btn btn-secondary" type="button" onClick={closeForm} disabled={saving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Save'}
            </button>
          </div>
        </form>
      ) : null}
      {loading ? <p>Loading…</p> : null}
      {!loading && !error ? (
        <div className="panel">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Location</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>{user.name}</td>
                  <td>{user.email}</td>
                  <td>{user.role?.name ?? '—'}</td>
                  <td>{user.location?.name ?? 'All locations'}</td>
                  <td>
                    <span className="status">
                      <span className={user.status === 'ACTIVE' ? 'dot active' : 'dot inactive'} />
                      {user.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    {canCreate ? (
                      <button className="linkish" type="button" onClick={() => openEdit(user)}>
                        Edit
                      </button>
                    ) : null}
                    {canDeactivate && user.status === 'ACTIVE' && user.id !== me.user.id ? (
                      <button className="linkish" type="button" onClick={() => setPending(user)}>
                        Deactivate
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {pending ? (
        <Dialog
          title="Deactivate"
          body={`Deactivate ${pending.name}? They will not be able to sign in.`}
          confirmLabel="Deactivate"
          busy={deactivating}
          onConfirm={confirmDeactivate}
          onClose={() => {
            if (!deactivating) setPending(null);
          }}
        />
      ) : null}
    </>
  );
}
