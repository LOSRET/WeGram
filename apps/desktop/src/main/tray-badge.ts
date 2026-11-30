/**
 * The unread badge drawn onto the tray icon (多账号: the total across accounts).
 *
 * Windows' notification area gives an app a 16 px slot and no badge API, so the
 * only way to show "something arrived" is to put the pixels into the icon itself.
 * The tray PNG is 32 px (see tray-icon.ts), which leaves room for a dot that still
 * reads after the shell downscales it.
 *
 * The input is the same BGRA buffer `nativeImage.toBitmap()` returns and
 * `createFromBitmap()` accepts, so the caller can round-trip without a PNG
 * encoder. Chromium's bitmaps are top-down, so the dot sits in the top-right
 * corner of the picture.
 */
export interface BitmapImage {
  /** Raw BGRA pixels, row-major. */
  data: Buffer
  width: number
  height: number
}

/** WeChat's badge red; the white ring keeps it readable on the green icon. */
const DOT = { b: 0x51, g: 0x51, r: 0xfa }
const RING = { b: 0xff, g: 0xff, r: 0xff }

export interface BadgeGeometry {
  /** Circle centre, in pixels. */
  cx: number
  cy: number
  /** The red disc. */
  radius: number
  /** The white ring around it. */
  ring: number
}

/**
 * Where the dot sits on an icon of this width: inset by a margin so the ring is
 * never clipped by the icon's transparent corner, which is what made the first
 * render look like a ball hanging off the picture.
 */
export function badgeGeometry(width: number): BadgeGeometry {
  const radius = Math.max(3, Math.round(width * 0.125))
  const ring = Math.max(2, Math.round(radius * 0.5))
  const margin = Math.max(1, Math.round(width * 0.03))
  return { cx: width - margin - radius - ring, cy: margin + radius + ring, radius, ring }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Returns a copy of `image` with a red dot (and its white ring) in the top-right
 * corner. Pure: the input buffer is never touched, so the unbaged icon can be
 * reused when the count reaches zero.
 */
export function withUnreadDot(image: BitmapImage): BitmapImage {
  const { width, height } = image
  const out = Buffer.from(image.data)
  // A dot around an eighth of the icon: big enough to see at 16 px, small
  // enough that the speech bubbles stay recognisable.
  const { cx, cy, radius, ring } = badgeGeometry(width)
  const outer = radius + ring

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy)
      if (distance > outer) continue
      // Soft edge: one pixel of coverage instead of a jagged circle.
      const coverage = clamp(outer - distance, 0, 1)
      if (coverage <= 0) continue
      const colour = distance <= radius ? DOT : RING
      const index = (y * width + x) * 4
      const existing = (out[index + 3] ?? 0) / 255
      const alpha = coverage + existing * (1 - coverage)
      const ratio = existing * (1 - coverage)
      out[index] = Math.round(colour.b * coverage + (out[index] ?? 0) * ratio)
      out[index + 1] = Math.round(colour.g * coverage + (out[index + 1] ?? 0) * ratio)
      out[index + 2] = Math.round(colour.r * coverage + (out[index + 2] ?? 0) * ratio)
      out[index + 3] = Math.round(alpha * 255)
    }
  }
  return { data: out, width, height }
}
