import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  COMPOSER_INPUT_DEFAULT,
  clampComposerInputHeight,
  composerInputAfterDrag,
  composerInputAfterKey,
  maxComposerInputHeight,
} from './composerSize'
import { invoke } from './ipc'

/** What the card's top-edge grip needs: the value, its bounds, and the gesture. */
export interface ComposerResizeControl {
  readonly height: number
  /** The current window's ceiling, for `aria-valuemax` and End. */
  readonly max: number
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void
  /** The window lost the pointer (blur, a native drag): end the gesture cleanly. */
  onLostPointerCapture: (event: ReactPointerEvent<HTMLDivElement>) => void
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void
  onDoubleClick: () => void
}

interface DragState {
  pointerId: number
  startY: number
  startHeight: number
}

/**
 * The last height this renderer painted. The composer unmounts when the reader
 * opens a channel (its 服务号 bar takes the slot) or leaves the chat entirely;
 * starting every remount from `ui.db`'s asynchronous answer would flash the
 * default box and move the transcript back and forth. `ui.db` still decides for
 * a new window — this only saves the round trip inside one process.
 */
let remembered: number | null = null

/**
 * 输入卡片高度 (design doc §9.2): the chat composer's draggable textarea height.
 *
 * The value lives in `ui.db` (`ui:getComposerHeight` / `ui:setComposerHeight`),
 * one row for the whole app — the same card follows the reader from chat to chat,
 * like the player's volume. A drag repaints on every move but writes once, on
 * release; a keyboard step writes at once. The stored height is a *preference*,
 * not the live value: a short window clamps it for display (taking the rectangle
 * away from the transcript would otherwise leave no chat), and a later taller
 * window returns to the number the reader chose.
 */
export function useComposerHeight(): ComposerResizeControl {
  const initial = remembered ?? COMPOSER_INPUT_DEFAULT
  const [height, setHeight] = useState(initial)
  const [max, setMax] = useState(() => maxComposerInputHeight(window.innerHeight))
  const [dragging, setDragging] = useState(false)
  /** What the reader chose, before the current window clamps it. */
  const desired = useRef(initial)
  /** The effective value, so a pointerup/keydown callback never reads stale state. */
  const heightRef = useRef(initial)
  /** What `ui.db` already holds: a drag that ends where it started writes nothing. */
  const saved = useRef(initial)
  const drag = useRef<DragState | null>(null)
  /** A drag or key press outranks the saved answer that may still be in flight. */
  const touched = useRef(false)

  const paint = useCallback((next: number): void => {
    remembered = next
    heightRef.current = next
    setHeight((previous) => (previous === next ? previous : next))
  }, [])

  const store = useCallback((value: number): void => {
    saved.current = value
    void invoke('ui:setComposerHeight', { height: value }).catch(() => undefined)
  }, [])

  // The saved row is optional: a missing one, or a failed read, keeps the
  // measured default — exactly what an install that never dragged already has.
  useEffect(() => {
    let cancelled = false
    void invoke('ui:getComposerHeight')
      .then((stored) => {
        if (cancelled || stored === null || touched.current) return
        desired.current = stored
        const effective = clampComposerInputHeight(stored, window.innerHeight)
        saved.current = effective
        paint(effective)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [paint])

  // A window resize re-derives the ceiling; growing back restores the preference
  // instead of leaving the box at the smaller window's clamp.
  useEffect(() => {
    const onResize = (): void => {
      setMax(maxComposerInputHeight(window.innerHeight))
      paint(clampComposerInputHeight(desired.current, window.innerHeight))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [paint])

  // The pointer leaves the handle while the box grows: without this the cursor
  // turns back into a text caret over the transcript halfway through the drag.
  useEffect(() => {
    if (!dragging) return
    document.body.classList.add('wx-composer-resizing')
    return () => {
      document.body.classList.remove('wx-composer-resizing')
    }
  }, [dragging])

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    touched.current = true
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: heightRef.current,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }, [])

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      const state = drag.current
      if (!state || state.pointerId !== event.pointerId) return
      const next = composerInputAfterDrag(
        state.startHeight,
        state.startY,
        event.clientY,
        window.innerHeight,
      )
      desired.current = next
      paint(next)
    },
    [paint],
  )

  const finishDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      const state = drag.current
      if (!state || state.pointerId !== event.pointerId) return
      drag.current = null
      setDragging(false)
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
      if (heightRef.current !== saved.current) store(heightRef.current)
    },
    [store],
  )

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>): void => {
      const next = composerInputAfterKey(heightRef.current, event.key, window.innerHeight)
      if (next === null) return
      event.preventDefault()
      touched.current = true
      if (next === heightRef.current) return
      desired.current = next
      paint(next)
      store(next)
    },
    [paint, store],
  )

  const onDoubleClick = useCallback((): void => {
    touched.current = true
    const next = clampComposerInputHeight(COMPOSER_INPUT_DEFAULT, window.innerHeight)
    desired.current = next
    paint(next)
    if (next !== saved.current) store(next)
  }, [paint, store])

  return {
    height,
    max,
    onPointerDown,
    onPointerMove,
    onPointerUp: finishDrag,
    onPointerCancel: finishDrag,
    onLostPointerCapture: finishDrag,
    onKeyDown,
    onDoubleClick,
  }
}
