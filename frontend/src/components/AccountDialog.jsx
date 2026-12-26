import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { changePassword } from '../services/api';
import Dialog from './Dialog';
import { Notice } from './Ui';

// Any staff member: change your own password, or sign out.
export default function AccountDialog({ user, onClose, onSignOut, signingOut }) {
  const [form, setForm] = useState({ current: '', next: '', repeat: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false);
  const save = async e => {
    e.preventDefault(); setError(''); setDone(false);
    if (form.next !== form.repeat) { setError('The two new passwords are not the same.'); return; }
    setBusy(true);
    try { await changePassword(form.current, form.next); setForm({ current: '', next: '', repeat: '' }); setDone(true); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return <Dialog title="Your account" onClose={onClose}><form className="ds-form" onSubmit={save}>
    <p className="ds-helper">Signed in as {user.name || user.username} (@{user.username}). To change your password, fill in the boxes below. Your other devices will be signed out.</p>
    <input type="text" autoComplete="username" value={user.username} readOnly hidden/>
    {[['current', 'Current password', 'current-password'], ['next', 'New password', 'new-password'], ['repeat', 'New password again', 'new-password']].map(([key, label, complete]) => <label className="ds-label" key={key}>{label}<input type="password" required minLength={key === 'current' ? 1 : 12} maxLength={256} autoComplete={complete} className="ds-input" value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })}/>{key === 'next' && <span className="ds-helper">Use at least 12 characters.</span>}</label>)}
    {error && <Notice>{error}</Notice>}{done && <Notice success>Password changed.</Notice>}
    <button disabled={busy} className="ds-button ds-button-full">{busy ? 'Saving...' : 'Change password'}</button>
    <button type="button" disabled={signingOut} onClick={onSignOut} className="ds-button ds-button-secondary ds-button-full"><LogOut size={16}/>Sign out</button>
  </form></Dialog>;
}
