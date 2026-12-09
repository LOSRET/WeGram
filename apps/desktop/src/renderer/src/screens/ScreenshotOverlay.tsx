import type { ScreenshotState } from '@wegram/protocol'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useEffect, useRef, useState } from 'react'

import { errorMessage, invoke } from '@renderer/lib/ipc'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * 截图's selection overlay (design doc §9.11.3): the frozen screen fills a
 * frameless window, the reader drags a rectangle, and the crop is encoded here.
 *
 * The crop is a canvas job on purpose. The preview is the display at physical
 * resolution, while the drag arrives in CSS pixels; drawing the image through one
 * scale factor keeps a 125 % or 150 % display exact, where a nativeImage.crop in
 * main would have to guess which units its rectangle is in.
 */
export function ScreenshotOverlay() {
  const [state, setState] = useState<ScreenshotState | null>(null)
  const [rect, setRect] = useState<Rect | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    let cancelled = false
    void invoke('screenshot:state')
      .then((next) => {
        if (!cancelled) setState(next)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(errorMessage(failure))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const cancel = (): void => {
    void invoke('screenshot:cancel')
  }

  const confirm = async (): Promise<void> => {
    const image = imageRef.current
    if (!image || !rect || busy) return
    const scaleX = image.naturalWidth / window.innerWidth
    const scaleY = image.naturalHeight / window.innerHeight
    const sourceX = Math.max(0, Math.round(rect.x * scaleX))
    const sourceY = Math.max(0, Math.round(rect.y * scaleY))
    const sourceWidth = Math.max(1, Math.round(rect.width * scaleX))
    const sourceHeight = Math.max(1, Math.round(rect.height * scaleY))
    const canvas = document.createElement('canvas')
    canvas.width = sourceWidth
    canvas.height = sourceHeight
    const context = canvas.getContext('2d')
    if (!context) {
      setError('无法创建截图画布')
      return
    }
    context.drawImage(
      image,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      sourceWidth,
      sourceHeight,
    )
    const dataUrl = canvas.toDataURL('image/png')
    const png = dataUrl.slice(dataUrl.indexOf(',') + 1)
    setBusy(true)
    setError(null)
    try {
      const answer = await invoke('screenshot:capture', { png })
      // Main closes the window on success; only a total failure keeps it open.
      if (!answer.copied && !answer.saved) setError('截图既没有复制也没有保存')
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        cancel()
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        void confirm()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const point = (event: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } => ({
    x: event.clientX,
    y: event.clientY,
  })

  const start = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    const at = point(event)
    startRef.current = at
    setRect({ x: at.x, y: at.y, width: 0, height: 0 })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const move = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const from = startRef.current
    if (!from) return
    const at = point(event)
    setRect({
      x: Math.min(from.x, at.x),
      y: Math.min(from.y, at.y),
      width: Math.abs(at.x - from.x),
      height: Math.abs(at.y - from.y),
    })
  }

  const end = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!startRef.current) return
    startRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    // A click is not a selection: drop it so the reader can start over.
    setRect((current) =>
      current && current.width >= 4 && current.height >= 4 ? current : null,
    )
  }

  const barTop = rect ? Math.min(rect.y + rect.height + 8, window.innerHeight - 52) : 0
  const barLeft = rect ? Math.max(8, Math.min(rect.x, window.innerWidth - 232)) : 0
  const scale = state ? state.width / window.innerWidth : 1

  return (
    <div
      className="wx-shot"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {state ? (
        <img
          ref={imageRef}
          className="wx-shot__image"
          src={state.image}
          alt=""
          draggable={false}
        />
      ) : (
        <div className="wx-shot__loading">正在截取屏幕…</div>
      )}

      {rect ? (
        <div
          className="wx-shot__rect"
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height,
          }}
        >
          <span className="wx-shot__size">
            {Math.round(rect.width * scale)} × {Math.round(rect.height * scale)}
          </span>
        </div>
      ) : (
        <div className="wx-shot__shade" />
      )}

      {!rect ? <div className="wx-shot__tip">拖动选择区域，Esc 取消</div> : null}

      {rect ? (
        <div
          className="wx-shot__bar"
          style={{ left: barLeft, top: barTop }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <span className="wx-shot__size-text">
            {Math.round(rect.width * scale)} × {Math.round(rect.height * scale)}
          </span>
          <button type="button" className="wx-shot__cancel" onClick={cancel}>
            取消
          </button>
          <button
            type="button"
            className="wx-shot__confirm"
            disabled={busy}
            onClick={() => void confirm()}
          >
            {busy ? '处理中…' : '复制截图'}
          </button>
        </div>
      ) : null}

      {error ? <div className="wx-shot__error">{error}</div> : null}
    </div>
  )
}
