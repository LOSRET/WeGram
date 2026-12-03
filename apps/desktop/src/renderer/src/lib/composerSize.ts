/**
 * The one rule behind the input card's draggable height (design doc §9.2).
 *
 * WeChat 4.x lets the reader drag the card's top edge: the textarea grows upward,
 * the transcript gives way, and the tool row stays glued to the card's bottom.
 * Three numbers have to agree (the default the stylesheet draws, the floor a drag
 * may not pass, and the cap the current window allows), and the drag/keyboard
 * arithmetic must not live in the component — so it is all here, pure and tested.
 */

/** The measured card: `.wx-composer__input`'s min-height (HANDOFF §5.2). */
export const COMPOSER_INPUT_DEFAULT = 84

/** A drag cannot make the box shorter than the card the client already draws. */
export const COMPOSER_INPUT_MIN = COMPOSER_INPUT_DEFAULT

/**
 * The absolute cap, whatever the window height: on a 1080-px display the pane is
 * about 1 000 px tall, and a taller box than this stops reading as a chat input.
 */
export const COMPOSER_INPUT_MAX = 480

/** One arrow-key press; Page Up/Down move by 48 px (six arrows). */
export const COMPOSER_INPUT_STEP = 8
export const COMPOSER_INPUT_PAGE = 48

/**
 * What the pane must keep outside the textarea's growth: the 32 px title strip,
 * the 46 px pane header, the card's 42 px tool row, its 8 px bottom padding and a
 * transcript still worth reading (≥ 120 px) come to ~250 px. 280 leaves slack for
 * a reply bar and a 置顶 bar, so a tall input never leaves the messages a sliver.
 */
const COMPOSER_VIEWPORT_RESERVE = 280

/**
 * The tallest textarea this window can carry. A small window shrinks the cap
 * (never below the default, so the gesture stays usable); a tall one stops at
 * {@link COMPOSER_INPUT_MAX}.
 */
export function maxComposerInputHeight(viewportHeight: number): number {
  const viewport = Number.isFinite(viewportHeight) ? viewportHeight : 0
  return Math.max(
    COMPOSER_INPUT_MIN,
    Math.min(COMPOSER_INPUT_MAX, Math.round(viewport - COMPOSER_VIEWPORT_RESERVE)),
  )
}

/** Keeps any stored or dragged height inside the current window's bounds. */
export function clampComposerInputHeight(height: number, viewportHeight: number): number {
  if (!Number.isFinite(height)) return COMPOSER_INPUT_DEFAULT
  return Math.min(
    maxComposerInputHeight(viewportHeight),
    Math.max(COMPOSER_INPUT_MIN, Math.round(height)),
  )
}

/**
 * A pointer drag: moving the pointer up grows the box (the top edge follows the
 * cursor), moving it down shrinks it. The result is clamped as the drag runs, so
 * the caller can paint it on every move.
 */
export function composerInputAfterDrag(
  startHeight: number,
  startY: number,
  currentY: number,
  viewportHeight: number,
): number {
  return clampComposerInputHeight(startHeight + (startY - currentY), viewportHeight)
}

/**
 * The keyboard equivalent (`null` = this key is not a resize): ↑/↓ one step,
 * Page Up/Down one page, Home the floor, End the window's ceiling.
 */
export function composerInputAfterKey(
  height: number,
  key: string,
  viewportHeight: number,
): number | null {
  switch (key) {
    case 'ArrowUp':
      return clampComposerInputHeight(height + COMPOSER_INPUT_STEP, viewportHeight)
    case 'ArrowDown':
      return clampComposerInputHeight(height - COMPOSER_INPUT_STEP, viewportHeight)
    case 'PageUp':
      return clampComposerInputHeight(height + COMPOSER_INPUT_PAGE, viewportHeight)
    case 'PageDown':
      return clampComposerInputHeight(height - COMPOSER_INPUT_PAGE, viewportHeight)
    case 'Home':
      return COMPOSER_INPUT_MIN
    case 'End':
      return maxComposerInputHeight(viewportHeight)
    default:
      return null
  }
}
