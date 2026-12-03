import { COMPOSER_INPUT_MIN } from '../../lib/composerSize'
import type { ComposerResizeControl } from '../../lib/useComposerHeight'

/**
 * The chat card's top edge as WeChat's resize grip (design doc §9.2).
 *
 * It is a thin strip *straddling* the card's border, not a control inside the
 * text: the reader drags the edge that is already drawn, the cursor changes to
 * row-resize, and the box grows upward. The pointer handlers and the stored
 * height live in `useComposerHeight`; this component only exposes the gesture,
 * including the keyboard equivalent for readers who cannot drag.
 */
export function ComposerResizeHandle({ control }: { control: ComposerResizeControl }) {
  return (
    <div
      className="wx-composer__resize"
      role="separator"
      aria-orientation="horizontal"
      aria-label="调整输入框高度"
      aria-valuemin={COMPOSER_INPUT_MIN}
      aria-valuemax={control.max}
      aria-valuenow={control.height}
      tabIndex={0}
      title="拖动调整输入框高度，双击恢复默认"
      onPointerDown={control.onPointerDown}
      onPointerMove={control.onPointerMove}
      onPointerUp={control.onPointerUp}
      onPointerCancel={control.onPointerCancel}
      onLostPointerCapture={control.onLostPointerCapture}
      onKeyDown={control.onKeyDown}
      onDoubleClick={control.onDoubleClick}
    />
  )
}
