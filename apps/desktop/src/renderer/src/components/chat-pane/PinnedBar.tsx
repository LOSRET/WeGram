import type { ChatPinnedMessage } from '@wegram/protocol'

interface PinnedBarProps {
  pinned: ChatPinnedMessage
  /** Opens the 置顶消息 page that lists every pinned message of the chat. */
  onOpen: () => void
  onUnpin: () => void
}

/**
 * 置顶消息: the bar above the transcript while the chat has a pinned message.
 *
 * Telegram lets a chat pin several messages and previews the newest one this way;
 * WeChat has no such bar, which is why the whole feature sits behind a product
 * decision and this bar stays as quiet as possible — one line of text, and the ×
 * that unpins.
 *
 * The bar owns no state: the pane fetches the pin, and the body opens the full
 * 置顶消息 page (design doc §9.14) the way Telegram Desktop's top bar opens its
 * pinned-messages list; both actions go back through the pane so one place
 * decides what "now pinned" means.
 */
export function PinnedBar({ pinned, onOpen, onUnpin }: PinnedBarProps) {
  return (
    <div className="wx-pinned">
      <button type="button" className="wx-pinned__body" title="查看全部置顶消息" onClick={onOpen}>
        <span className="wx-pinned__label">置顶消息</span>
        <span className="wx-pinned__text">{pinned.text}</span>
      </button>
      <button type="button" className="wx-pinned__close" title="取消置顶" onClick={onUnpin}>
        ×
      </button>
    </div>
  )
}
