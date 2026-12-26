import { useState } from 'react';
import { Check } from 'lucide-react';
import { updatePreferences } from '../services/api';
import { useDineSync } from '../context/DineSyncContext';
import { Notice } from './Ui';

// Limits on orders sent from guests' phones. Each saves when you leave the box.
const LIMITS = [
  ['guest_max_per_dish', 'Most of one dish', 'In one order from a phone.', 10, 1, 1000],
  ['guest_max_items', 'Most dishes in one order', 'All dishes counted together.', 30, 1, 1000],
  ['guest_max_orders', 'Most orders in 5 minutes', 'For the whole table, not each phone.', 3, 1, 60],
  ['approval_above', 'Ask staff above (PKR)', 'A bigger order waits for staff to approve it before the kitchen sees it. 0 turns this off.', 10000, 0, 10000000],
];

export default function PhoneOrderLimits() {
  const { state, refreshState } = useDineSync();
  const config = state.config || {};
  const [saved, setSaved] = useState(''), [error, setError] = useState('');
  const save = async (input, key, current, min, max) => {
    const value = Number(input.value);
    if (input.value.trim() !== '' && value === current) return;
    setSaved(''); setError('');
    if (input.value.trim() === '' || !Number.isInteger(value) || value < min || value > max) {
      setError(`Enter a whole number from ${min} to ${max.toLocaleString()}.`); input.value = current; return;
    }
    try { await updatePreferences({ [key]: value }); await refreshState(); setSaved(key); }
    catch (e) { setError(e.message); input.value = current; }
  };
  return <section className="ds-card ds-card-padded ds-switches">
    <div className="ds-card-heading"><div><h2>Phone order limits</h2><p>These stop spam orders from guests' phones. Your waiters are never limited.</p></div></div>
    {error && <Notice>{error}</Notice>}
    <div className="ds-switch-list">{LIMITS.map(([key, title, help, fallback, min, max]) => {
      const current = config[key] ?? fallback;
      return <label key={key} className="ds-switch-row">
        <span className="ds-switch-text"><strong>{title}</strong><span>{help}</span>{saved === key && <em className="ds-switch-state is-saved"><Check size={13}/>Saved</em>}</span>
        <input key={current} type="number" inputMode="numeric" min={min} max={max} className="ds-input ds-limit-input" defaultValue={current}
          onBlur={e => save(e.target, key, current, min, max)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}/>
      </label>;
    })}</div>
  </section>;
}
