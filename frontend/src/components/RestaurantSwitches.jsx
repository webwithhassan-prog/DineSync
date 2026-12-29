import { useState } from 'react';
import { Check } from 'lucide-react';
import { updatePreferences } from '../services/api';
import { useDineSync } from '../context/DineSyncContext';
import { Notice } from './Ui';

// Restaurant switches. Each one saves the moment it is changed; there is no Save button.
const SWITCHES = [
  ['guest_can_open_table', 'Guests can open a table by scanning', 'No waiter needed to start. Keep this off if someone could photograph a QR code and order from outside.', false],
  ['require_table_code', 'Guests need a table code', 'After scanning, guests also type the four-digit code from their waiter.', false],
  ['simple_mode', 'Simple screens for staff', 'Staff see only what a busy shift needs. Turn off to show every advanced tool.', true],
];

export default function RestaurantSwitches() {
  const { state, refreshState } = useDineSync();
  const config = state.config || {};
  const [saving, setSaving] = useState(''), [saved, setSaved] = useState(''), [error, setError] = useState('');
  const value = (key, fallback) => (config[key] ?? fallback) !== false;
  const change = async (key, on) => {
    setSaving(key); setSaved(''); setError('');
    try { await updatePreferences({ [key]: on }); await refreshState(); setSaved(key); }
    catch (e) { setError(e.message); }
    finally { setSaving(''); }
  };
  return <section className="ds-card ds-card-padded ds-switches">
    <div className="ds-card-heading"><div><h2>Restaurant settings</h2><p>Changes save straight away and apply to every screen and phone.</p></div></div>
    {error && <Notice>{error}</Notice>}
    <div className="ds-switch-list">{SWITCHES.map(([key, title, help, fallback]) => {
      const on = value(key, fallback), off = key === 'guest_can_open_table' && value('require_table_code', false);
      return <label key={key} className={`ds-switch-row ${off ? 'is-disabled' : ''}`}>
        <span className="ds-switch-text"><strong>{title}</strong><span>{off ? 'Turn off "Guests need a table code" first.' : help}</span>
          {saving === key ? <em className="ds-switch-state">Saving...</em> : saved === key ? <em className="ds-switch-state is-saved"><Check size={13}/>Saved</em> : null}</span>
        <input type="checkbox" role="switch" className="ds-switch" checked={on && !off} disabled={!!saving || off} onChange={e => change(key, e.target.checked)}/>
      </label>;
    })}</div>
  </section>;
}
