/**
 * 快捷键's key capture (design doc §9.11.3).
 *
 * The settings panel turns one keydown into an Electron accelerator string; main
 * registers it with `globalShortcut`. A bare letter or digit is refused (it would
 * swallow that key in every application), while a function key is allowed on its
 * own. The accepted keys are deliberately a small, unambiguous set: a key the
 * accelerator parser and the reader would spell differently is worse than asking
 * for another one.
 */

export interface AcceleratorKey {
  key: string
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
}

const NAMED_KEYS: Record<string, string> = {
  ' ': 'Space',
  Spacebar: 'Space',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Insert: 'Insert',
  Delete: 'Delete',
  Tab: 'Tab',
  Enter: 'Return',
  Backspace: 'Backspace',
}

function normalizeKey(raw: string): string | null {
  if (!raw) return null
  if (/^[a-z]$/i.test(raw)) return raw.toUpperCase()
  if (/^[0-9]$/.test(raw)) return raw
  if (/^F([1-9]|1[0-9]|2[0-4])$/i.test(raw)) return raw.toUpperCase()
  return NAMED_KEYS[raw] ?? null
}

/** The accelerator a keydown would register, or null when it is not usable. */
export function acceleratorFromKey(event: AcceleratorKey): string | null {
  const key = normalizeKey(event.key)
  if (!key) return null

  const modifiers: string[] = []
  if (event.ctrlKey) modifiers.push('Control')
  if (event.altKey) modifiers.push('Alt')
  if (event.shiftKey) modifiers.push('Shift')
  if (event.metaKey) modifiers.push('Super')

  const functionKey = /^F([1-9]|1[0-9]|2[0-4])$/.test(key)
  if (modifiers.length === 0 && !functionKey) return null
  return [...modifiers, key].join('+')
}

/** What the panel prints: Ctrl+Alt+W, not Control+Alt+W. */
export function formatAccelerator(accelerator: string): string {
  return accelerator
    .split('+')
    .map((part) => {
      if (part === 'Control') return 'Ctrl'
      if (part === 'Super') return 'Win'
      if (part === 'Return') return 'Enter'
      return part
    })
    .join('+')
}
