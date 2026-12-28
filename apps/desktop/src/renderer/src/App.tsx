import { errorMessage, invoke } from '@renderer/lib/ipc'
import { LockScreen } from '@renderer/components/LockScreen'
import { MainShell } from '@renderer/components/MainShell'
import { PerfPanel } from '@renderer/components/PerfPanel'
import { useAppStore } from '@renderer/store/useAppStore'
import type { MessageOp } from '@wegram/protocol'
import { useEffect, useState } from 'react'

import { classifySeq, needsResync } from './lib/eventSeq'
import { activateChat } from './lib/openChat'
import { findChat } from './store/reducers'

/** Page sizes for the re-sync reads — the same ones the panes open with. */
const RESYNC_CHAT_LIMIT = 100
const RESYNC_MESSAGE_LIMIT = 50
/** Collapse a burst of holes into one repair. */
const RESYNC_DELAY_MS = 250

export function App() {
  const auth = useAppStore((state) => state.auth)
  /** 多账号: the account whose data this window holds (see setAccounts). */
  const activeAccountId = useAppStore((state) => state.activeAccountId)
  const theme = useAppStore((state) => state.theme)
  const messageTextSize = useAppStore((state) => state.messageTextSize)
  /** 本地锁: main owns the answer; this window only covers the account when it is on. */
  const [locked, setLocked] = useState(false)
  const ready = auth.kind === 'ready'

  useEffect(() => {
    let cancelled = false
    void invoke('lock:get')
      .then((state) => {
        if (!cancelled) setLocked(state.locked)
      })
      .catch(() => {
        // A failed read must not put the app behind a lock it cannot open.
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset['theme'] = theme
  }, [theme])

  // 消息字号 (design doc §9.11.3): the stylesheet's `--wx-msg-scale` hangs off this
  // attribute, so the whole transcript (bubbles, rich blocks, captions) rescales
  // without every row subscribing to the store.
  useEffect(() => {
    document.documentElement.dataset['msgSize'] = messageTextSize
  }, [messageTextSize])

  // One subscription set for the whole app: every store mutation flows from here.
  useEffect(() => {
    const store = useAppStore.getState()
    const typingTimers = new Map<number, number>()

    const scheduleTypingExpiry = (chatId: number, until: number): void => {
      const existing = typingTimers.get(chatId)
      if (existing !== undefined) window.clearTimeout(existing)
      const delay = Math.max(0, until - Date.now()) + 250
      typingTimers.set(
        chatId,
        window.setTimeout(() => {
          typingTimers.delete(chatId)
          useAppStore.getState().setTyping(chatId, false)
        }, delay),
      )
    }

    /**
     * Event-order guard (design doc §7.3, "every event carries `seq`; the renderer is
     * expected to detect gaps and re-sync").
     *
     * Every `evt:*` channel draws from one counter, so a hole means state the
     * renderer will never be told about again: a dropped `evt:chats` batch leaves the
     * list's preview and unread counts stale, a dropped `evt:messages` batch leaves a
     * message missing until the chat is reopened. Instead of pretending, the repair
     * re-reads what the stream mutates and merges it through the same reducer.
     */
    let lastSeq: number | null = null
    let resyncTimer: number | null = null
    let resyncing = false

    const resync = async (): Promise<void> => {
      // Signing in or out resets every collection the repair would touch, and the
      // shell fetches the list itself the moment it becomes ready.
      if (useAppStore.getState().auth.kind !== 'ready' || resyncing) return
      resyncing = true
      const accountId = useAppStore.getState().activeAccountId
      try {
        const [chats, archivedChats] = await Promise.all([
          invoke('chats:list', { limit: RESYNC_CHAT_LIMIT, offset: 0 }),
          invoke('chats:list', { limit: RESYNC_CHAT_LIMIT, offset: 0, list: 'archive' }),
        ])
        // A switch while the reads were in flight changed every collection they
        // describe; merging now would put the old account's rows into the new one.
        if (
          useAppStore.getState().auth.kind !== 'ready' ||
          useAppStore.getState().activeAccountId !== accountId
        ) {
          return
        }
        const state = useAppStore.getState()
        /**
         * A list still holding only the first page can be replaced, which also
         * removes chats deleted during the gap. A list that has been paged further
         * must keep its extra pages, so each fresh row goes through the chat-op
         * router (an upsert removes the id from the other list, so an archive move
         * missed during the gap cannot leave the chat in both lists).
         */
        if (state.chats.length <= RESYNC_CHAT_LIMIT) state.setChats(chats)
        else state.applyChatOps(chats.map((chat) => ({ op: 'upsert' as const, chat })))
        if (state.archivedChats.length <= RESYNC_CHAT_LIMIT) state.setArchivedChats(archivedChats)
        else
          state.applyChatOps(archivedChats.map((chat) => ({ op: 'upsert' as const, chat })))

        const activeChatId = state.activeChatId
        if (activeChatId !== null) {
          const page = await invoke('messages:history', {
            chatId: activeChatId,
            limit: RESYNC_MESSAGE_LIMIT,
          })
          if (useAppStore.getState().activeAccountId !== accountId) return
          /**
           * Applied as ops, not written with `setHistory`: `setHistory` replaces the
           * whole list with one page, which would throw away every older page a reader
           * paged back to. `upsertMessage` appends what is missing and overwrites what
           * changed, which is exactly "repair without moving the viewport".
           */
          const ops: MessageOp[] = page.messages.map((message) => ({ op: 'replace', message }))
          /**
           * The fresh page is the newest window. A delivered message that was in
           * memory inside that id range and is absent from the page was deleted
           * while events were lost; pending/failed rows are local and stay. Forums
           * page by topic, so they keep the replace-only repair.
           */
          const chat = findChat(state, activeChatId)
          const oldest = page.messages[0]?.id
          if (
            chat?.forum !== true &&
            oldest !== undefined &&
            (state.historyTopicByChat[activeChatId] ?? null) === null
          ) {
            const present = new Set(page.messages.map((message) => message.id))
            const missing = (state.messagesByChat[activeChatId] ?? [])
              .filter(
                (message) =>
                  message.id >= oldest &&
                  message.sendingState === undefined &&
                  !present.has(message.id),
              )
              .map((message) => message.id)
            if (missing.length > 0) {
              ops.push({ op: 'delete', chatId: activeChatId, messageIds: missing })
            }
          }
          useAppStore.getState().applyMessageOps(activeChatId, ops)
        }
      } catch (cause) {
        useAppStore.getState().setError(`事件流断档，重新同步失败：${errorMessage(cause)}`)
      } finally {
        resyncing = false
      }
    }

    const scheduleResync = (): void => {
      if (resyncTimer !== null) return
      resyncTimer = window.setTimeout(() => {
        resyncTimer = null
        void resync()
      }, RESYNC_DELAY_MS)
    }

    const track = (seq: number): void => {
      const verdict = classifySeq(lastSeq, seq)
      // A duplicate keeps the baseline where it is: moving it would turn the next
      // genuinely contiguous event into a "gap".
      if (verdict === 'duplicate') return
      lastSeq = seq
      if (needsResync(verdict)) scheduleResync()
    }

    const unsubscribers = [
      window.tg.on('evt:auth', (event) => {
        track(event.seq)
        // 多账号: the shell holds one account's data. A login window's stream (or a
        // background account's) must not repaint this window's header.
        if (event.accountId !== useAppStore.getState().activeAccountId) return
        store.setAuth(event.payload)
      }),
      window.tg.on('evt:connection', (event) => {
        track(event.seq)
        if (event.accountId !== useAppStore.getState().activeAccountId) return
        store.setConnection(event.payload)
      }),
      /**
       * These carry a `seq` but are acted on by other windows (the login window
       * and the settings window). The shell still has to advance its baseline, or
       * the next shell event looks like a gap and starts an unnecessary resync.
       */
      window.tg.on('evt:boot', (event) => {
        track(event.seq)
      }),
      window.tg.on('evt:proxy', (event) => {
        track(event.seq)
      }),
      /**
       * 多账号: the account list the switcher paints. Global channel: it describes
       * the app, not one account's stream.
       */
      window.tg.on('evt:accounts', (event) => {
        track(event.seq)
        store.setAccounts(event.payload.accounts)
      }),
      /**
       * 设置 → 外观 (or the OS, while 跟随系统 is on) repaints the shell from here.
       * The settings window sends the change, so without this event the shell would
       * keep the old theme until the next restart (design doc §9.11.4).
       */
      window.tg.on('evt:theme', (event) => {
        track(event.seq)
        useAppStore.getState().setTheme(event.payload.theme)
      }),
      window.tg.on('evt:settings', (event) => {
        track(event.seq)
        useAppStore.getState().setSendKey(event.payload.sendKey)
        useAppStore.getState().setMessageTextSize(event.payload.messageTextSize)
      }),
      window.tg.on('evt:chats', (event) => {
        track(event.seq)
        if (event.accountId !== useAppStore.getState().activeAccountId) return
        store.applyChatOps(event.payload.ops)
      }),
      window.tg.on('evt:messages', (event) => {
        track(event.seq)
        if (event.accountId !== useAppStore.getState().activeAccountId) return
        const { chatId, ops } = event.payload
        store.applyMessageOps(chatId, ops)
        // 话题: an arrival is the only signal a topic row's own counter gets, so
        // its badge moves here rather than waiting for a page (lib/topics.ts).
        useAppStore.getState().noteTopicMessages(chatId, ops)
      }),
      window.tg.on('evt:avatars', (event) => {
        track(event.seq)
        if (event.accountId !== useAppStore.getState().activeAccountId) return
        store.setUserAvatars(event.payload.avatars)
      }),
      window.tg.on('evt:status', (event) => {
        track(event.seq)
        if (event.accountId !== useAppStore.getState().activeAccountId) return
        store.setPeerStatus(event.payload.userId, event.payload.status)
      }),
      window.tg.on('evt:typing', (event) => {
        track(event.seq)
        if (event.accountId !== useAppStore.getState().activeAccountId) return
        // `updateChatAction` is a one-shot event: without an expiry timer the
        // header would claim "typing" forever (§6.1).
        const { chatId, until } = event.payload
        if (until > Date.now()) {
          store.setTyping(chatId, true)
          scheduleTypingExpiry(chatId, until)
        } else {
          store.setTyping(chatId, false)
        }
      }),
      window.tg.on('evt:file', (event) => {
        track(event.seq)
        if (event.accountId !== useAppStore.getState().activeAccountId) return
        const payload = event.payload
        useAppStore.getState().setMediaProgress(
          payload.fileId,
          {
            downloaded: payload.downloaded,
            total: payload.total,
            completed: Boolean(payload.completed),
            uploading: Boolean(payload.uploading),
          },
          payload.url,
        )
      }),
      /**
       * 数据与存储 deleted cached files. Every URL the shell cached may point into
       * a file that no longer exists, so dropping them is what lets the visible
       * bubbles (and stickers) download again instead of failing forever.
       */
      window.tg.on('evt:mediaCleared', (event) => {
        track(event.seq)
        useAppStore.getState().clearMediaUrls()
      }),
      window.tg.on('evt:stickerSets', (event) => {
        track(event.seq)
        if (event.accountId !== useAppStore.getState().activeAccountId) return
        store.noteStickerSetsChanged()
      }),
      /**
       * 话题 (design doc §9.12): a rename, a pin, a close or a deletion. TDLib's
       * update carries only part of a topic, so the open list re-reads its page
       * instead of patching a row — one version bump drives that.
       */
      window.tg.on('evt:topics', (event) => {
        track(event.seq)
        if (event.accountId !== useAppStore.getState().activeAccountId) return
        const { chatId, ops } = event.payload
        /**
         * Whole rows (a topic read answers `getForumTopic`): patch them and do NOT
         * re-read the page — TDLib's updates describe half a topic, these do not.
         * Without rows the change is half an object and the list re-reads its page.
         */
        if (ops !== undefined && ops.length > 0) {
          store.applyTopicOps(chatId, ops)
          return
        }
        store.noteTopicsChanged()
      }),
      /**
       * 定位到聊天位置: the viewer hands one message back, main has already raised
       * the shell above it. The request goes into the store *before* the
       * conversation activates, because the first-page fetch reads it to page
       * around that row instead of opening on the newest message.
       */
      window.tg.on('evt:locate', (event) => {
        track(event.seq)
        const { chatId, messageId, topicId } = event.payload
        const state = useAppStore.getState()
        const chat = findChat(state, chatId)
        if (chat) {
          state.requestLocate(chatId, messageId)
          // A forum hit (a notification or the viewer's 定位) names its topic:
          // opening the chat must land in that topic, not in whatever was open.
          if (state.activeChatId !== chatId) activateChat(chat)
          if (topicId !== undefined) useAppStore.getState().setActiveTopic(topicId)
          return
        }
        // A notification can name a chat the list has not paged in yet: ask for
        // its summary, then land on the message the toast was about.
        void invoke('chats:get', { chatId })
          .then((fresh) => {
            const next = useAppStore.getState()
            next.applyChatOps([{ op: 'upsert', chat: fresh }])
            next.requestLocate(chatId, messageId)
            activateChat(fresh)
            if (topicId !== undefined) useAppStore.getState().setActiveTopic(topicId)
          })
          .catch((cause) => useAppStore.getState().setError(errorMessage(cause)))
      }),
      /**
       * 本地锁 (design doc §9.11.3): a global event, so every window knows. The shell
       * is the one that paints the cover; main closes the settings / viewer windows
       * before it publishes, which is why they never need to handle this.
       */
      window.tg.on('evt:lock', (event) => {
        track(event.seq)
        setLocked(event.payload.locked)
      }),
      window.tg.on('evt:error', (event) => {
        track(event.seq)
        store.setError(event.payload.message)
      }),
    ]
    return () => {
      if (resyncTimer !== null) window.clearTimeout(resyncTimer)
      for (const timer of typingTimers.values()) window.clearTimeout(timer)
      typingTimers.clear()
      unsubscribers.forEach((unsubscribe) => unsubscribe())
    }
  }, [])

  useEffect(() => {
    void (async () => {
      const store = useAppStore.getState()
      try {
        const [info, authState, accounts, settings, connection] = await Promise.all([
          invoke('app:info'),
          invoke('auth:state'),
          invoke('accounts:list'),
          invoke('settings:get'),
          /**
           * The shell is created after the login window, so TDLib may already be
           * online and `evt:connection` (a change-only stream) would never say so:
           * the rail would read 离线 on a perfectly connected client.
           */
          invoke('network:connection'),
        ])
        store.setInfo(info)
        store.setAuth(authState)
        store.setAccounts(accounts)
        store.setTheme(settings.theme)
        store.setSendKey(settings.sendKey)
        store.setMessageTextSize(settings.messageTextSize)
        store.setConnection(connection)
      } catch (error) {
        store.setError(errorMessage(error))
      }
    })()
  }, [])

  useEffect(() => {
    if (!ready) return
    void (async () => {
      try {
        // Both lists, because 已归档会话 is the conversation list's first row and
        // has to be there on the first paint. `Promise.all` keeps one error path.
        const [chats, archivedChats] = await Promise.all([
          invoke('chats:list', { limit: 100, offset: 0 }),
          invoke('chats:list', { limit: 100, offset: 0, list: 'archive' }),
        ])
        const store = useAppStore.getState()
        store.setChats(chats)
        store.setArchivedChats(archivedChats)
      } catch (error) {
        useAppStore.getState().setError(errorMessage(error))
      }
    })()
    // 多账号: the list belongs to the account that is showing, so a switch has to
    // fetch it again even though `ready` never became false.
  }, [ready, activeAccountId])

  /**
   * The shell window only exists once an account is signed in (`login:enter`),
   * and the main process closes it the moment authorization leaves `ready`. The
   * short gap while `auth:state` is in flight paints the window background
   * instead of an empty three-column shell.
   */
  if (!ready) return null

  return (
    <>
      {/* 多账号: a switch remounts the shell, so no component can keep the old
          account's list, transcript or scroll position. */}
      <MainShell key={activeAccountId ?? 0} />
      {locked ? <LockScreen onUnlocked={() => setLocked(false)} /> : null}
      {showPerfPanel ? <PerfPanel /> : null}
    </>
  )
}

const showPerfPanel =
  import.meta.env.DEV && typeof window !== 'undefined' && window.location.search.includes('perf=1')
