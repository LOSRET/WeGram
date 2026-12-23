/**
 * The arithmetic behind the video window's player bar (design doc §9.5).
 *
 * Kept pure and DOM-free so the clock format, the seek clamp and the progress
 * ratio are unit-tested instead of being re-derived inside the component.
 */

/** What the 倍速 menu offers, slowest first; the client's list. */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const

export type PlaybackRate = (typeof PLAYBACK_RATES)[number]

/** `00:51`, and `1:02:03` past the hour — the client pads to mm:ss. */
export function playerClock(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (hours > 0)
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

/** 0…1 of the timeline; a missing or zero duration is an empty bar, not NaN. */
export function progressRatio(current: number, duration: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(duration) || duration <= 0) return 0
  return Math.min(1, Math.max(0, current / duration))
}

/** The slice of `TimeRanges` the player reads; kept structural so this stays DOM-free. */
export type BufferedRangeList = {
  readonly length: number
  start(index: number): number
  end(index: number): number
}

/** A buffered slice of the timeline, as 0…1 fractions of the whole clip. */
export type BufferedSpan = {
  start: number
  end: number
}

/** Clamp, sort and coalesce 0…1 spans; the one merge rule for live and remembered runs. */
function mergedSpans(fragments: readonly BufferedSpan[]): BufferedSpan[] {
  const pieces = fragments
    .map((span) => ({
      start: Math.min(1, Math.max(0, span.start)),
      end: Math.min(1, Math.max(0, span.end)),
    }))
    .filter(
      (span) => Number.isFinite(span.start) && Number.isFinite(span.end) && span.end > span.start,
    )
    .sort((left, right) => left.start - right.start || left.end - right.end)
  const merged: BufferedSpan[] = []
  for (const piece of pieces) {
    const last = merged[merged.length - 1]
    if (last && piece.start <= last.end) {
      if (piece.end > last.end) last.end = piece.end
    } else {
      merged.push(piece)
    }
  }
  return merged
}

/**
 * The element's buffered ranges as sorted, non-overlapping fractions of the clip.
 *
 * `<video>.buffered` can carry several disjoint ranges after a seek or while a
 * sparse stream fills in. Clamping to the known duration keeps those ranges on
 * the bar, and merging touching ones avoids seams from double-painting.
 */
export function bufferedSpans(
  ranges: BufferedRangeList | null | undefined,
  duration: number,
): BufferedSpan[] {
  if (!ranges || !Number.isFinite(duration) || duration <= 0) return []
  const pieces: BufferedSpan[] = []
  const count = Number.isFinite(ranges.length) ? ranges.length : 0
  for (let index = 0; index < count; index += 1) {
    const start = ranges.start(index)
    const end = ranges.end(index)
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue
    const from = Math.max(0, Math.min(duration, start))
    const to = Math.max(0, Math.min(duration, end))
    if (to <= from) continue
    pieces.push({ start: from / duration, end: to / duration })
  }
  return mergedSpans(pieces)
}

/**
 * Union the runs already known for this file with newly reported ones.
 *
 * The viewer accumulates what it has seen so a range doesn't turn grey again
 * just because the element evicted it or the window was reopened. Returning
 * the previous array when nothing changed keeps React and the save IPC quiet.
 */
export function mergeBufferedSpans(
  existing: BufferedSpan[],
  incoming: readonly BufferedSpan[],
): BufferedSpan[] {
  const merged = mergedSpans([...existing, ...incoming])
  const unchanged =
    merged.length === existing.length &&
    merged.every(
      (span, index) => span.start === existing[index]?.start && span.end === existing[index]?.end,
    )
  return unchanged ? existing : merged
}

/** A relative seek (←/→ in the window) clamped to the clip. */
export function seekTarget(current: number, duration: number, delta: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(duration) || duration <= 0) return 0
  return Math.min(duration, Math.max(0, current + delta))
}

/** A click/drag on the timeline: ratio → seconds. */
export function timeAtRatio(ratio: number, duration: number): number {
  if (!Number.isFinite(ratio) || !Number.isFinite(duration) || duration <= 0) return 0
  return Math.min(duration, Math.max(0, ratio * duration))
}

/* ---------- 音量 (design doc §9.5) ---------- */

/** The client opens a clip at full volume; so does an unreadable stored level. */
export const DEFAULT_VOLUME = 1

/** One ↑/↓ on the volume capsule. */
export const VOLUME_STEP = 0.05

/** A stored level clamped to 0…1; anything unreadable is full volume, never silence. */
export function readVolume(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_VOLUME
  return Math.min(1, Math.max(0, value))
}

/**
 * A drag on the vertical capsule: its top is 100 % and its bottom 0 %, so the
 * pointer's offset from the track's top edge is the inverse of the level. A
 * degenerate box (height 0, before the capsule is laid out) reads as 0 rather than
 * jumping to full volume under the pointer.
 */
export function volumeAtPoint(offsetY: number, height: number): number {
  if (!Number.isFinite(offsetY) || !Number.isFinite(height) || height <= 0) return 0
  return Math.min(1, Math.max(0, 1 - offsetY / height))
}

/** The bar draws the struck-through speaker for 静音 and for a level of 0. */
export function isSilent(muted: boolean, volume: number): boolean {
  return muted || readVolume(volume) <= 0
}
