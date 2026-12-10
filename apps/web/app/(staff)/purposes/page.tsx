'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useStaff } from '../../../components/staff';
import { ApiError, api } from '../../../lib/api';

type Purpose = { id: string; name: string; isOther: boolean; active: boolean; sortOrder: number };

export default function PurposesPage() {
  const me = useStaff();
  const canView = me.user.permissions.includes('purposes.view');
  const canCreate = me.user.permissions.includes('purposes.create');
  const canUpdate = me.user.permissions.includes('purposes.update');
  const [rows, setRows] = useState<Purpose[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(canView);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Purpose | null>(null);
  const [editName, setEditName] = useState('');

  async function load() {
    const data = await api<{ purposes: Purpose[] }>('/purposes');
    setRows(data.purposes);
  }

  useEffect(() => {
    if (!canView) return;
    load()
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong.'))
      .finally(() => setLoading(false));
  }, [canView]);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) {
      setNameError('Enter a purpose.');
      return;
    }
    setNameError('');
    setSaving(true);
    try {
      await api('/purposes', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      setName('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    if (editName.trim().length < 2) {
      setError('Enter a purpose.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api(`/purposes/${editing.id}`, { method: 'PATCH', body: JSON.stringify({ name: editName.trim() }) });
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  }

  async function toggle(row: Purpose) {
    setError('');
    try {
      await api(`/purposes/${row.id}`, { method: 'PATCH', body: JSON.stringify({ active: !row.active }) });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    }
  }

  if (!canView) return <p>You do not have access to this page.</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Purposes</h1>
          <p className="lede">Reasons a visitor can give for coming in.</p>
        </div>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {canCreate ? (
        <form className="panel panel-pad form-panel" onSubmit={onCreate} noValidate>
          <label className="field">
            <span>New purpose</span>
            <input value={name} onChange={(event) => setName(event.target.value)} />
            {nameError ? <span className="field-error">{nameError}</span> : null}
          </label>
          <div className="actions" style={{ marginTop: 16 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Add'}
            </button>
          </div>
        </form>
      ) : null}
      {editing ? (
        <form className="panel panel-pad form-panel" onSubmit={saveEdit} noValidate>
          <label className="field">
            <span>Name</span>
            <input value={editName} onChange={(event) => setEditName(event.target.value)} />
          </label>
          <div className="actions" style={{ marginTop: 16 }}>
            <button className="btn btn-secondary" type="button" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" disabled={saving}>
              Save
            </button>
          </div>
        </form>
      ) : null}
      {loading ? <p>Loading…</p> : null}
      {!loading ? (
        <div className="panel">
          <table>
            <thead>
              <tr>
                <th>Purpose</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td>
                    <span className="status">
                      <span className={row.active ? 'dot active' : 'dot inactive'} />
                      {row.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    {canUpdate && !row.isOther ? (
                      <button
                        className="linkish"
                        type="button"
                        onClick={() => {
                          setEditing(row);
                          setEditName(row.name);
                        }}
                      >
                        Edit
                      </button>
                    ) : null}{' '}
                    {canUpdate ? (
                      <button className="linkish" type="button" onClick={() => toggle(row)}>
                        {row.active ? 'Deactivate' : 'Activate'}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}
