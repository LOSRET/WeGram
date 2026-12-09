import { describe, expect, it } from 'vitest'

import { screenshotFileName } from './screenshot-name'

describe('screenshotFileName', () => {
  it('writes a sortable, Windows-safe name', () => {
    // Local time, no colons; the format is documented in the module.
    const name = screenshotFileName(new Date(2026, 11, 9, 18, 5, 7))
    expect(name).toBe('WeGram-20261209-180507.png')
    expect(name).not.toContain(':')
  })

  it('pads every field to two digits', () => {
    expect(screenshotFileName(new Date(2026, 0, 1, 0, 0, 0))).toBe('WeGram-20260101-000000.png')
  })
})
