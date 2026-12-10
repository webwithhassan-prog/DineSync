// Pure Web Audio API Acoustic Synthesizer - Zero External Assets!
// Generates warm, tactile acoustic feedback using oscillators and gain envelopes.

let audioCtx = null;
let soundMuted = false;

// Initialize mute state from localStorage
try {
  soundMuted = localStorage.getItem('dinesync_sound_muted') === 'true';
} catch {
  soundMuted = false;
}

export function isSoundMuted() {
  return soundMuted;
}

export function setSoundMuted(muted) {
  soundMuted = Boolean(muted);
  try {
    localStorage.setItem('dinesync_sound_muted', String(soundMuted));
  } catch {}
  return soundMuted;
}

export function toggleSoundMuted() {
  return setSoundMuted(!soundMuted);
}

function getAudioContext() {
  if (soundMuted) return null;
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * 1. Woodblock Pop: 45ms pitch envelope (320Hz -> 580Hz)
 * Plays on adding/removing items in the cart.
 */
export function playPop() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(580, now + 0.045);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.045);
  } catch {}
}

/**
 * 2. Harmonic Fifth Chime: (523.25Hz C5 -> 783.99Hz G5)
 * Plays when a new order hits the Kitchen KDS or changes station.
 */
export function playChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Note 1: C5
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(523.25, now);
    gain1.gain.setValueAtTime(0.25, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.28);

    // Note 2: G5 (Harmonic fifth)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(783.99, now + 0.12);
    gain2.gain.setValueAtTime(0, now);
    gain2.gain.setValueAtTime(0.3, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.5);
  } catch {}
}

/**
 * 3. Crisp Desk Bell: (1046.5Hz C6 with resonant harmonic decay)
 * Plays when a customer calls for Water, Napkins, or Bill.
 */
export function playBell() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const oscHarmonic = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, now); // C6

    oscHarmonic.type = 'triangle';
    oscHarmonic.frequency.setValueAtTime(2093.0, now); // C7 harmonic shimmer

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(gain);
    oscHarmonic.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    oscHarmonic.start(now);
    osc.stop(now + 0.45);
    oscHarmonic.stop(now + 0.45);
  } catch {}
}

/**
 * 4. Metallic Cashier Arpeggio: (880Hz -> 1318Hz -> 1760Hz)
 * Plays on checkout settlement, cash/card payment, or receipt print.
 */
export function playKaching() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [880, 1318.5, 1760]; // A5, E6, A6

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startTime = now + idx * 0.08;

      osc.type = idx === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(0.25, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.38);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + 0.38);
    });
  } catch {}
}

// Backward Compatibility Aliases
export const playKitchenChime = playChime;
export const playWaiterAlertChime = playBell;
export const playSuccessChime = playKaching;

/**
 * 5. Delayed Urgent Alert Ring:
 * Distinct dual-tone high-urgency ring (988Hz & 659Hz repeating: beep-boop beep-boop)
 * Plays when an alert or kitchen ticket is untouched/delayed for 1-2 minutes.
 */
export function playDelayedAlertAlarm() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const bursts = [
      { freq: 987.77, start: now, dur: 0.12 },
      { freq: 659.25, start: now + 0.14, dur: 0.14 },
      { freq: 987.77, start: now + 0.35, dur: 0.12 },
      { freq: 659.25, start: now + 0.49, dur: 0.22 },
    ];

    bursts.forEach(({ freq, start, dur }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.32, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + dur);
    });
  } catch {}
}
