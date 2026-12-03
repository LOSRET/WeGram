import { describe, expect, it } from 'vitest'

import {
  COMPOSER_INPUT_DEFAULT,
  COMPOSER_INPUT_MAX,
  COMPOSER_INPUT_MIN,
  COMPOSER_INPUT_PAGE,
  COMPOSER_INPUT_STEP,
  clampComposerInputHeight,
  composerInputAfterDrag,
  composerInputAfterKey,
  maxComposerInputHeight,
} from './composerSize'

describe('composerSize', () => {
  it('starts at the stylesheet default, which is also the floor', () => {
    expect(COMPOSER_INPUT_DEFAULT).toBe(84)
    expect(COMPOSER_INPUT_MIN).toBe(COMPOSER_INPUT_DEFAULT)
    expect(COMPOSER_INPUT_MAX).toBeGreaterThan(COMPOSER_INPUT_DEFAULT)
  })

  it('caps by the window height, never below the default', () => {
    // A 1080-px display leaves more than the absolute cap.
    expect(maxComposerInputHeight(1080)).toBe(COMPOSER_INPUT_MAX)
    // The shell's minimum window (600 px): 600 − 280.
    expect(maxComposerInputHeight(600)).toBe(320)
    // Between the floor and the absolute cap.
    expect(maxComposerInputHeight(400)).toBe(120)
    // A viewport too short to reserve anything still keeps the gesture usable.
    expect(maxComposerInputHeight(300)).toBe(COMPOSER_INPUT_MIN)
    expect(maxComposerInputHeight(Number.NaN)).toBe(COMPOSER_INPUT_MIN)
  })

  it('clamps a stored height into the current window', () => {
    expect(clampComposerInputHeight(40, 1080)).toBe(COMPOSER_INPUT_MIN)
    expect(clampComposerInputHeight(300, 1080)).toBe(300)
    expect(clampComposerInputHeight(900, 1080)).toBe(COMPOSER_INPUT_MAX)
    expect(clampComposerInputHeight(900, 600)).toBe(320)
    expect(clampComposerInputHeight(Number.NaN, 1080)).toBe(COMPOSER_INPUT_DEFAULT)
  })

  it('grows when the top edge is dragged up and shrinks when dragged down', () => {
    expect(composerInputAfterDrag(84, 500, 400, 1080)).toBe(184)
    expect(composerInputAfterDrag(184, 500, 550, 1080)).toBe(134)
    // Neither direction can leave the window's bounds, however far the pointer goes.
    expect(composerInputAfterDrag(84, 5000, -5000, 1080)).toBe(COMPOSER_INPUT_MAX)
    expect(composerInputAfterDrag(184, 500, 900, 1080)).toBe(COMPOSER_INPUT_MIN)
    expect(composerInputAfterDrag(84, 5000, -5000, 600)).toBe(320)
  })

  it('maps the keyboard to the same bounds', () => {
    expect(composerInputAfterKey(100, 'ArrowUp', 1080)).toBe(100 + COMPOSER_INPUT_STEP)
    expect(composerInputAfterKey(100, 'ArrowDown', 1080)).toBe(100 - COMPOSER_INPUT_STEP)
    expect(composerInputAfterKey(100, 'PageUp', 1080)).toBe(100 + COMPOSER_INPUT_PAGE)
    // A page down would pass the floor; the floor wins.
    expect(composerInputAfterKey(100, 'PageDown', 1080)).toBe(COMPOSER_INPUT_MIN)
    expect(composerInputAfterKey(300, 'PageDown', 1080)).toBe(300 - COMPOSER_INPUT_PAGE)
    expect(composerInputAfterKey(100, 'Home', 1080)).toBe(COMPOSER_INPUT_MIN)
    expect(composerInputAfterKey(100, 'End', 1080)).toBe(COMPOSER_INPUT_MAX)
    expect(composerInputAfterKey(100, 'End', 600)).toBe(320)
    expect(composerInputAfterKey(100, 'Enter', 1080)).toBeNull()
  })
})
