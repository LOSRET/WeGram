import { describe, expect, it } from 'vitest'

import { acceleratorFromKey, formatAccelerator } from './accelerator'

const key = (patch: Partial<Parameters<typeof acceleratorFromKey>[0]>) => ({
  key: '',
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...patch,
})

describe('acceleratorFromKey', () => {
  it('builds an Electron accelerator from modifiers and a letter', () => {
    expect(acceleratorFromKey(key({ key: 'w', ctrlKey: true, altKey: true }))).toBe('Control+Alt+W')
    expect(acceleratorFromKey(key({ key: 'ArrowDown', shiftKey: true }))).toBe('Shift+Down')
  })

  it('refuses a modifier alone and a bare printable key', () => {
    expect(acceleratorFromKey(key({ key: 'Control', ctrlKey: true }))).toBeNull()
    expect(acceleratorFromKey(key({ key: 'a' }))).toBeNull()
    expect(acceleratorFromKey(key({ key: '1' }))).toBeNull()
  })

  it('allows a function key without modifiers', () => {
    expect(acceleratorFromKey(key({ key: 'F8' }))).toBe('F8')
    expect(acceleratorFromKey(key({ key: 'f24' }))).toBe('F24')
  })

  it('ignores a key it cannot spell the same way twice', () => {
    expect(acceleratorFromKey(key({ key: 'Dead', ctrlKey: true }))).toBeNull()
    expect(acceleratorFromKey(key({ key: ';', ctrlKey: true }))).toBeNull()
  })

  it('maps named keys to Electron names', () => {
    expect(acceleratorFromKey(key({ key: ' ', ctrlKey: true }))).toBe('Control+Space')
    expect(acceleratorFromKey(key({ key: 'Enter', ctrlKey: true }))).toBe('Control+Return')
  })
})

describe('formatAccelerator', () => {
  it('prints the names the panel uses', () => {
    expect(formatAccelerator('Control+Alt+W')).toBe('Ctrl+Alt+W')
    expect(formatAccelerator('Control+Shift+Return')).toBe('Ctrl+Shift+Enter')
  })
})
