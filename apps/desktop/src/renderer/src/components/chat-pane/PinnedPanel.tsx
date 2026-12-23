import type { ChatSummary, Message } from '@wegram/protocol'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react'

import { errorMessage, invoke } from '../../lib/ipc'
import { mergePinnedPage, PINNED_LOAD_MORE_AT } from '../../lib/pinned'
import { selfIdentity } from '../../lib/self'
import { useEscapeKey } from '../../lib/useEscapeKey'
import { useEnterOnOpen } from '../../lib/useSlidingPanel'
import { ViewerSource } from '../../lib/viewerSource'
import { useAppStore } from '../../store/useAppStore'
import { MessageRow } from '../message-list/MessageRow'
import { senderAvatarUrl } from '../message-list/senderAvatar'
import { OverlayScrollbar } from '../OverlayScrollbar'

/** Controls inside a message row that own their click: links, media, polls, buttons. */
const INTERACTIVE = 'button, a, video, audio, input, textarea, select, summary'

function BackIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M12.5 4.5 7 10l5.5 5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

interface PinnedPanelProps {
  chat: ChatSummary
  /** The open forum topic's own pins; null is the whole chat. */
  topicId: number | null
  open: boolean
  onClose: () => void
  /** The reader picked a pinned message: locate it in the transcript. */
  onPick: (message: Message) => void
  /** 评论 / 写评论 under a pinned post: the chat's discussion view opens over this page. */
  onOpenComments: (message: Message) => void
  onOpenStickerSet: (setId: string) => void
}

/**
 * 置顶消息列表 (design doc §9.14): Telegram Desktop's pinned-messages page.
 *
 * The pinned bar above the transcript opens it. It is the full pane, sliding in
 * from the right over the transcript (the discussion view's gesture), with a
 * 返回 button and Esc closing it. The transcript underneath stays mounted and
 * untouched, so going back lands on the exact scroll position the reader left.
 *
 * Every pinned message of the chat (or the open forum topic) is drawn newest
 * first with the transcript's own `MessageRow`; older pins come from TDLib's
 * cursor as the reader nears the end. Picking a row closes the page and hands
 * the message to the pane's existing locate path, which jumps to the original
 * message in the transcript. The page owns its own fetch: nothing is written to
 * `messagesByChat`, so it can never disturb the transcript window. A channel
 * post keeps its 评论 bar: the discussion view opens above this page (z-index)
 * and 返回 lands back on the pinned list, not on the transcript.
 */
export function PinnedPanel({
  chat,
  topicId,
  open,
  onClose,
  onPick,
  onOpenComments,
  onOpenStickerSet,
}: PinnedPanelProps) {
  const [messages, setMessages] = useState<Message[]>([])
  const [total, setTotal] = useState(-1)
  /** TDLib's cursor for the next older page; 0 = no more pins. */
  const [cursor, setCursor] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const backRef = useRef<HTMLButtonElement | null>(null)
  const loadingRef = useRef(false)
  /** False between unmount and a StrictMode remount: a late answer is dropped. */
  const aliveRef = useRef(true)

  const auth = useAppStore((state) => state.auth)
  const userAvatars = useAppStore((state) => state.userAvatars)
  const self = useMemo(() => selfIdentity(auth), [auth])
  const entered = useEnterOnOpen(open)

  const load = useCallback(
    async (fromMessageId?: number): Promise<void> => {
      if (loadingRef.current) return
      loadingRef.current = true
      setLoading(true)
      setError(null)
      try {
        const page = await invoke('chats:pinnedMessages', {
          chatId: chat.id,
          ...(topicId === null ? {} : { topicId }),
          ...(fromMessageId === undefined || fromMessageId === 0 ? {} : { fromMessageId }),
        })
        if (!aliveRef.current) return
        setMessages((current) =>
          mergePinnedPage(current, page.messages, fromMessageId === undefined),
        )
        setTotal(page.total)
        setCursor(page.nextFromMessageId)
        setLoaded(true)
      } catch (err) {
        if (aliveRef.current) setError(errorMessage(err))
      } finally {
        if (aliveRef.current) {
          loadingRef.current = false
          setLoading(false)
        }
      }
    },
    [chat.id, topicId],
  )

  // A fresh mount reads the newest page again: pins and their text may have
  // changed since the page was last on screen.
  useEffect(() => {
    void load()
  }, [load])

  // Unmounting mid-request drops its answer instead of setting state on a dead page.
  // (StrictMode's simulated unmount re-arms this; the in-flight request is kept.)
  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  useEffect(() => {
    backRef.current?.focus({ preventScroll: true })
  }, [])

  useEscapeKey(onClose, { stopPropagation: true })

  const loadMore = useCallback((): void => {
    if (cursor === 0 || loadingRef.current || error !== null) return
    void load(cursor)
  }, [cursor, error, load])

  // The first page can be shorter than the pane (or the pane can grow): keep
  // pulling older pins while the list has not filled the viewport and a cursor remains.
  useEffect(() => {
    if (!loaded || loading || error !== null || cursor === 0) return
    const el = scrollRef.current
    if (!el) return
    if (el.scrollHeight <= el.clientHeight + PINNED_LOAD_MORE_AT) void load(cursor)
  }, [cursor, error, load, loaded, loading, messages.length])

  const onScroll = (): void => {
    const el = scrollRef.current
    if (!el) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - PINNED_LOAD_MORE_AT) loadMore()
  }

  /** Retry the page that failed: the first page when nothing landed, else the next older one. */
  const retry = (): void => {
    if (messages.length === 0 || cursor === 0) void load()
    else void load(cursor)
  }

  const onRowClick = (event: MouseEvent<HTMLDivElement>, message: Message): void => {
    if (event.target instanceof Element && event.target.closest(INTERACTIVE) !== null) return
    if (window.getSelection()?.toString()) return
    onPick(message)
  }

  const onRowKeyDown = (event: KeyboardEvent<HTMLDivElement>, message: Message): void => {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onPick(message)
  }

  const noopMenu = useCallback((): void => undefined, [])
  const count = total >= 0 ? total : messages.length

  return (
    <div className="wx-pinned-clip">
      <section
        className={`wx-pinned-page${entered ? ' is-open' : ''}`}
        role="dialog"
        aria-label="置顶消息"
        aria-hidden={!open}
      >
        <header className="wx-pinned-page__header">
          <button
            ref={backRef}
            type="button"
            className="wx-ghost-btn wx-pinned-page__back"
            onClick={onClose}
            title="返回"
            aria-label="返回"
          >
            <BackIcon />
          </button>
          <div className="wx-pinned-page__titles">
            <h2 className="wx-pinned-page__title">置顶消息</h2>
            <span className="wx-pinned-page__subtitle">
              {loaded ? `${count} 条置顶` : '正在加载…'}
            </span>
          </div>
        </header>

        <div className="wx-pinned-page__body" ref={hostRef}>
          <div className="wx-pinned-page__scroll" ref={scrollRef} onScroll={onScroll}>
            <div className="wx-pinned-page__list">
              {error !== null ? (
                <div className="wx-pinned-page__hint">
                  <span>{error}</span>
                  <button type="button" className="wx-pinned-page__retry" onClick={retry}>
                    重试
                  </button>
                </div>
              ) : null}
              {!loaded && error === null ? (
                <div className="wx-pinned-page__hint">正在加载置顶消息…</div>
              ) : null}
              {loaded && messages.length === 0 && error === null ? (
                <div className="wx-pinned-page__hint">这个会话还没有置顶消息</div>
              ) : null}
              {loaded && messages.length > 0 ? (
                <ViewerSource value={messages}>
                  {messages.map((message) => (
                    <div
                      key={message.id}
                      className="wx-pinned-page__row"
                      role="button"
                      tabIndex={0}
                      data-message-id={message.id}
                      title="定位到原消息"
                      onClick={(event) => onRowClick(event, message)}
                      onKeyDown={(event) => onRowKeyDown(event, message)}
                    >
                      <MessageRow
                        chat={chat}
                        messages={[message]}
                        repliedTo={null}
                        self={self}
                        avatarUrl={senderAvatarUrl(message, chat, self, userAvatars)}
                        readOutboxMaxId={Number.MAX_SAFE_INTEGER}
                        onOpenMenu={noopMenu}
                        onOpenComments={onOpenComments}
                        onOpenStickerSet={onOpenStickerSet}
                      />
                    </div>
                  ))}
                </ViewerSource>
              ) : null}
              {loading && loaded ? (
                <div className="wx-pinned-page__hint">正在加载更早的置顶消息…</div>
              ) : null}
            </div>
          </div>
          <OverlayScrollbar scrollerRef={scrollRef} hostRef={hostRef} />
        </div>
      </section>
    </div>
  )
}
