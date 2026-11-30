import { describe, expect, it } from 'vitest'

import { badgeGeometry, withUnreadDot } from './tray-badge'

/** A tiny solid-green icon, in the same BGRA order Electron hands us. */
function greenIcon(size = 16): { data: Buffer; width: number; height: number } {
  const data = Buffer.alloc(size * size * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 0x07 // B
    data[i + 1] = 0xc1 // G
    data[i + 2] = 0x60 // R
    data[i + 3] = 0xff // A
  }
  return { data, width: size, height: size }
}

function pixel(
  image: { data: Buffer; width: number },
  x: number,
  y: number,
): { b: number; g: number; r: number; a: number } {
  const i = (y * image.width + x) * 4
  return {
    b: image.data[i] ?? 0,
    g: image.data[i + 1] ?? 0,
    r: image.data[i + 2] ?? 0,
    a: image.data[i + 3] ?? 0,
  }
}

describe('withUnreadDot', () => {
  it('paints a red dot in the top-right corner', () => {
    const source = greenIcon(16)
    const image = withUnreadDot(source)
    const { cx, cy } = badgeGeometry(16)
    const dot = pixel(image, cx, cy)
    expect(dot.a).toBe(255)
    expect(dot.r).toBeGreaterThan(0xfa - 8)
    expect(dot.g).toBeLessThan(0x70)
    expect(dot.b).toBeLessThan(0x70)
  })

  it('leaves the rest of the icon alone and copies the buffer', () => {
    const source = greenIcon(16)
    const before = Buffer.from(source.data)
    const image = withUnreadDot(source)
    expect(source.data).toEqual(before)
    const corner = pixel(image, 0, 15)
    expect(corner).toEqual({ b: 0x07, g: 0xc1, r: 0x60, a: 0xff })
  })

  it('keeps the ring opaque over a transparent corner', () => {
    const source = greenIcon(16)
    source.data[source.data.length - 1] = 0
    const image = withUnreadDot(source)
    const { cx, cy } = badgeGeometry(16)
    const centre = pixel(image, cx, cy)
    expect(centre.a).toBe(255)
  })
})
