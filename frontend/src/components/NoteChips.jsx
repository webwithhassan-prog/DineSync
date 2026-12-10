import React from 'react';
import { Check } from 'lucide-react';

// Common kitchen requests, sent in English so the kitchen always reads the same words.
export const QUICK_NOTES = ['Less spicy', 'Extra spicy', 'No onions', 'Sauce on the side', 'Extra crispy'];

const parts = value => (value || '').split(',').map(part => part.trim()).filter(Boolean);
const has = (value, chip) => parts(value).some(part => part.toLowerCase() === chip.toLowerCase());

// Adds the request to the note, or takes it out if it is already there. Typed text is kept.
export function toggleNote(value, chip, limit = 140) {
  const list = parts(value);
  const next = has(value, chip) ? list.filter(part => part.toLowerCase() !== chip.toLowerCase()) : [...list, chip];
  return next.join(', ').slice(0, limit);
}

export default function NoteChips({ value, onChange, limit = 140, label = 'Quick notes', translate = text => text, tone = 'guest', exclude = [] }) {
  // Leave out requests the dish already offers as an option, such as "Extra Spicy".
  const skip = new Set(exclude.map(option => option.toLowerCase()));
  return (
    <div className={`note-chips note-chips-${tone}`} role="group" aria-label={label}>
      {QUICK_NOTES.filter(chip => !skip.has(chip.toLowerCase())).map(chip => {
        const on = has(value, chip);
        return (
          <button type="button" key={chip} aria-pressed={on} className={on ? 'is-on' : ''} onClick={() => onChange(toggleNote(value, chip, limit))}>
            {on && <Check size={13} strokeWidth={2.4} aria-hidden="true" />}
            {translate(chip)}
          </button>
        );
      })}
    </div>
  );
}
