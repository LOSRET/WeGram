import type { Message } from '@wegram/protocol'

/**
 * The 置顶消息 page slides in from the right like the discussion view.
 * `pinned.css` carries the same duration and `style-contract.test.ts` pins it.
 */
export const PINNED_PANEL_ANIM_MS = 250

/** Pixels from the bottom of the pinned page that ask for the next older page. */
export const PINNED_LOAD_MORE_AT = 120

/**
 * Adds one page of pinned messages to the rows already on screen. The newest page
 * replaces what was there (a fresh open); later pages append. TDLib's cursor can
 * overlap a page boundary, so ids already present are dropped rather than drawn
 * twice.
 */
export function mergePinnedPage(
  current: readonly Message[],
  incoming: readonly Message[],
  replace: boolean,
): Message[] {
  if (replace) return [...incoming]
  const seen = new Set(current.map((message) => message.id))
  return [...current, ...incoming.filter((message) => !seen.has(message.id))]
}
