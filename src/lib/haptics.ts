// Light haptic feedback where the device supports it (Android Chrome); a no-op elsewhere.
export function vibrate(pattern: number | number[] = 10): void {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* unsupported */
  }
}
