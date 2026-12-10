// Mobile Haptic Feedback Utility using Navigator.vibrate

export function triggerHapticLight() {
  if (typeof window !== 'undefined' && 'navigator' in window && 'vibrate' in navigator) {
    try {
      navigator.vibrate(15);
    } catch {
      // Ignore browsers that block vibration without gesture
    }
  }
}

export function triggerHapticAlert() {
  if (typeof window !== 'undefined' && 'navigator' in window && 'vibrate' in navigator) {
    try {
      navigator.vibrate(30);
    } catch {
      // Ignore
    }
  }
}

export function triggerHapticFeedback(intensity = 'light') {
  if (typeof window !== 'undefined' && 'navigator' in window && 'vibrate' in navigator) {
    try {
      if (intensity === 'medium') {
        navigator.vibrate(25);
      } else if (intensity === 'heavy') {
        navigator.vibrate([40, 30, 40]);
      } else {
        navigator.vibrate(15);
      }
    } catch {
      // Ignore
    }
  }
}

