import { useCallback, useEffect, useRef, useState } from 'react'

import { invoke } from '../../lib/ipc'

/**
 * The last fold value this renderer painted. A composer card remounts when the
 * reader switches chats; waiting for `ui.db`'s answer on every remount would
 * flash the panel open before folding it. `ui.db` still decides for a new window.
 */
let remembered: boolean | null = null

/**
 * 表情面板折叠态: whether the picker drops to its tab strip. One local
 * preference for the whole app, stored in `ui.db` (`ui:getPickerFolded` /
 * `ui:setPickerFolded`). A missing row, corrupt value or failed read all mean
 * unfolded, which is how every install behaved before the panel could fold.
 */
export function usePickerFolded(): {
  folded: boolean
  setFolded: (folded: boolean) => void
} {
  const [folded, setFoldedState] = useState(remembered ?? false)
  /** A click outranks the saved answer that may still be in flight. */
  const touched = useRef(false)

  useEffect(() => {
    if (remembered !== null) return
    let cancelled = false
    void invoke('ui:getPickerFolded')
      .then((stored) => {
        if (cancelled || touched.current) return
        remembered = stored
        setFoldedState(stored)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const setFolded = useCallback((next: boolean): void => {
    touched.current = true
    remembered = next
    setFoldedState((previous) => (previous === next ? previous : next))
    void invoke('ui:setPickerFolded', { folded: next }).catch(() => undefined)
  }, [])

  return { folded, setFolded }
}
