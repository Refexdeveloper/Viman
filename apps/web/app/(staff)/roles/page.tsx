'use client';

import { useEffect, useMemo, useState } from 'react';
import { Dialog } from '../../../components/dialog';
import { useStaff } from '../../../components/staff';
import { ApiError, api } from '../../../lib/api';

type Permission = { id: string; key: string; label: string };
type RoleRow = { id: string; name: string; permissionIds: string[] };

function sameIds(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  const sortedLeft = [...left].sort();
  const sortedRight = [...right].sort();
  return sortedLeft.every((id, index) => id === sortedRight[index]);
}

export default function RolesPage() {
  const me = useStaff();
  const canView = me.user.permissions.includes('roles.view');
  const canUpdate = me.user.permissions.includes('roles.update');
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(canView);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  async function load(keepId?: string) {
    const data = await api<{ permissions: Permission[]; roles: RoleRow[] }>('/roles');
    setPermissions(data.permissions);
    setRoles(data.roles);
    const next = data.roles.find((role) => role.id === keepId) ?? data.roles[0];
    if (next) {
      setSelectedId(next.id);
      setDraft(next.permissionIds);
    }
  }

  useEffect(() => {
    if (!canView) return;
    load()
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong.'))
      .finally(() => setLoading(false));
  }, [canView]);

  const selected = roles.find((role) => role.id === selectedId) ?? null;
  const dirty = selected ? !sameIds(draft, selected.permissionIds) : false;
  const locked = selected?.name === 'Super Administrator';
  const savedIds = useMemo(() => selected?.permissionIds ?? [], [selected]);

  function choose(role: RoleRow) {
    setSelectedId(role.id);
    setDraft(role.permissionIds);
    setFormError('');
  }

  function toggle(id: string) {
    setDraft((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function save() {
    if (!selected) return;
    setSaving(true);
    setFormError('');
    try {
      await api(`/roles/${selected.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissionIds: draft }),
      });
      setConfirming(false);
      await load(selected.id);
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
          <h1>Roles</h1>
          <p className="lede">What each role is allowed to do.</p>
        </div>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {loading ? <p>Loading…</p> : null}
      {!loading && selected ? (
        <div className="split">
          <div className="panel role-list">
            {roles.map((role) => (
              <button
                key={role.id}
                type="button"
                className={role.id === selected.id ? 'role-btn selected' : 'role-btn'}
                onClick={() => choose(role)}
              >
                {role.name}
              </button>
            ))}
          </div>
          <div className="panel panel-pad">
            <h2>{selected.name}</h2>
            {formError ? <p className="form-error">{formError}</p> : null}
            <div style={{ marginTop: 12 }}>
              {permissions.map((permission) => (
                <label className="check" key={permission.id}>
                  <input
                    type="checkbox"
                    checked={draft.includes(permission.id)}
                    disabled={locked || !canUpdate || saving}
                    onChange={() => toggle(permission.id)}
                  />
                  {permission.label}
                </label>
              ))}
            </div>
            {locked ? <p className="hint">User and role access stays on for this role.</p> : null}
            {canUpdate ? (
              <div className="actions role-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={!dirty || saving}
                  onClick={() => {
                    setDraft(savedIds);
                    setFormError('');
                  }}
                >
                  Cancel
                </button>
                <button
                  className="btn btn-primary"
                  type="button"
                  disabled={!dirty || saving}
                  onClick={() => setConfirming(true)}
                >
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      {confirming ? (
        <Dialog
          title="Save"
          body="Save permission changes?"
          confirmLabel="Save"
          busy={saving}
          onConfirm={save}
          onClose={() => {
            if (!saving) setConfirming(false);
          }}
        />
      ) : null}
    </>
  );
}
