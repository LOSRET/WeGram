import type { ChatJoinState, LinkPreview, Message } from '@wegram/protocol'
import { useCallback, useEffect, useState } from 'react'

import { loadLatestWindow } from '../../lib/anchoredWindow'
import { botStartText } from '../../lib/botStart'
import { useBotStartInfo } from '../../lib/useBotStartInfo'
import { topicUnreadMarker, transcriptReadMarkers } from '../../lib/topics'
import { INFO_PANEL_ANIM_MS } from '../../lib/chatInfo'
import { editTargetOf } from '../../lib/editTarget'
import { activeForceReply } from '../../lib/forceReply'
import { activeReplyKeyboard } from '../../lib/replyKeyboard'
import { errorMessage, invoke } from '../../lib/ipc'
import { findChat } from '../../store/reducers'
import { useAppStore } from '../../store/useAppStore'
import { Composer } from '../Composer'
import { ConfirmDialog } from '../ConfirmDialog'
import { ForwardDialog } from '../ForwardDialog'
import { MessageList } from '../message-list'
import { ProfileCard } from '../ProfileCard'
import { StickerSetBox } from '../StickerSetBox'
import { ChannelBar } from './ChannelBar'
import { BotStartPlaceholder } from './BotStartPlaceholder'
import { ChatHeader } from './ChatHeader'
import { ChatInfoPanel } from './ChatInfoPanel'
import { usePinnedMessage } from './usePinnedMessage'
import { PinnedBar } from './PinnedBar'
import { PinnedPanel } from './PinnedPanel'
import { PINNED_PANEL_ANIM_MS } from '../../lib/pinned'
import { COMMENT_PANEL_ANIM_MS, commentKey } from '../../lib/comments'
import { useSlidingPanel } from '../../lib/useSlidingPanel'
import { CommentPanel } from './CommentPanel'
import {
  AnchorPendingPlaceholder,
  EmptyTranscriptPlaceholder,
  LoadingPlaceholder,
  NoChatPlaceholder,
} from './Placeholders'
import { createMessageActions, type PendingDelete } from './messageActions'
import { useChatHistory } from './useChatHistory'
import { useMarkRead } from './useMarkRead'
import { usePeerStatus } from './usePeerStatus'
import { TopicsTabs } from './topics/TopicsTabs'

/**
 * The conversation pane: header, transcript, composer and the modals they open.
 *
 * Data comes from two places on purpose: `useChatHistory` owns fetching and the
 * saved reading position, `createMessageActions` owns writes. This component keeps
 * only rendering and the modal/popover state.
 *
 * One ordering rule to preserve: the list must not mount before the landing position
 * is known (`anchorKnown`), because `MessageList` captures its position once, on the
 * first paint. See `useChatHistory` and `docs/HANDOFF.md` (#2).
 */
export function ChatPane() {
  const activeChatId = useAppStore((state) => state.activeChatId)
  const chats = useAppStore((state) => state.chats)
  const archivedChats = useAppStore((state) => state.archivedChats)
  /** 预览会话: a chat opened from a link belongs to no list but still has a pane. */
  const previewChats = useAppStore((state) => state.previewChats)
  const messagesByChat = useAppStore((state) => state.messagesByChat)
  const hasMoreByChat = useAppStore((state) => state.hasMoreByChat)
  const replyToByChat = useAppStore((state) => state.replyToByChat)
  const botStartParametersByChat = useAppStore((state) => state.botStartParametersByChat)
  const editing = useAppStore((state) => state.editing)
  const typingByChat = useAppStore((state) => state.typingByChat)
  const unreadMarkers = useAppStore((state) => state.unreadMarkers)
  /** 话题 (design doc §9.12): which topic the reader is in, and its cached rows. */
  const activeTopicId = useAppStore((state) => state.activeTopicId)
  const topicsByChat = useAppStore((state) => state.topicsByChat)
  /** Which topic the transcript in memory belongs to (`null` = flat transcript). */
  const historyTopicByChat = useAppStore((state) => state.historyTopicByChat)
  /** 论坛展示方式 (design doc §9.12): tabs strip or the conversation-column sidebar. */
  const forumLayout = useAppStore((state) =>
    activeChatId === null ? undefined : state.forumLayoutByChat[activeChatId],
  )

  /**
   * Reported by the transcript: the newest message that has actually been on
   * screen. Kept with its chat id because the pane outlives the switch between
   * conversations, while the report belongs to one of them.
   */
  const [seen, setSeen] = useState<{ chatId: number; messageId: number } | null>(null)

  const [forwarding, setForwarding] = useState<Message | null>(null)
  const [deleting, setDeleting] = useState<PendingDelete | null>(null)
  /** 聊天信息 (design doc §9.9): `lib/useSlidingPanel` keeps it mounted while it slides. */
  const info = useSlidingPanel<undefined>(INFO_PANEL_ANIM_MS)
  const { open: openInfoPanel, close: closeInfo, isOpen: infoOpen, reset: resetInfo } = info
  /** 清空聊天记录 asks first: the history of a chat cannot be undeleted. */
  const [clearConfirm, setClearConfirm] = useState(false)
  /**
   * Channels: whether this account may post there. Asked once per chat and kept
   * for the session — switching back must not let the keyboard button flicker
   * through a round trip.
   */
  const [postRights, setPostRights] = useState<Record<number, boolean>>({})
  /** The channel whose composer was opened from the bar's keyboard switch. */
  const [channelInputChatId, setChannelInputChatId] = useState<number | null>(null)
  /** 频道底栏: membership, asked once per channel like `postRights`. */
  const [joinStates, setJoinStates] = useState<Record<number, ChatJoinState>>({})
  /** A 加入 / 申请加入 call is in flight, so the item cannot be pressed twice. */
  const [joinBusy, setJoinBusy] = useState(false)
  /** 申请加入 was sent: the bar reports it instead of offering the request again. */
  const [joinRequested, setJoinRequested] = useState<Record<number, boolean>>({})
  /** A mute call is in flight, so the bar cannot be double-toggled. */
  const [muteBusy, setMuteBusy] = useState(false)
  /** The same guard for 置顶聊天. */
  const [pinBusy, setPinBusy] = useState(false)
  /** 资料卡: the person whose card is open, or null while it is closed. */
  const [profileUserId, setProfileUserId] = useState<number | null>(null)
  /**
   * 资料卡 (§9.9) is one sheet for every way in — a private chat's title, a message
   * avatar, a 聊天信息 member face — so the opener is one stable callback: a fresh
   * arrow per row would defeat `MessageRow`'s `memo`.
   */
  const openProfile = useCallback((userId: number): void => {
    setProfileUserId(userId)
  }, [])
  /** 贴纸包: the set a clicked sticker message belongs to (design doc §8.5). */
  const [stickerSetId, setStickerSetId] = useState<string | null>(null)
  /** 机器人首次会话: one 开始 press at a time, like the composer's send. */
  const [startingBot, setStartingBot] = useState(false)

  /** The full-pane discussion view (design doc §9.8); it keeps its message while it slides. */
  const comments = useSlidingPanel<Message>(COMMENT_PANEL_ANIM_MS)
  const { open: openCommentsPanel, close: closeComments, reset: resetComments } = comments
  /**
   * 置顶消息列表 (design doc §9.14): the page the pinned bar opens, sliding over
   * the transcript like 评论 while the transcript underneath keeps its place.
   */
  const pinsPage = useSlidingPanel<undefined>(PINNED_PANEL_ANIM_MS)
  const { open: openPinsPage, close: closePins, reset: resetPins, isOpen: pinsOpen } = pinsPage
  const openPins = useCallback((): void => {
    openPinsPage(undefined)
  }, [openPinsPage])

  const openInfo = useCallback((): void => {
    openInfoPanel(undefined)
  }, [openInfoPanel])

  const toggleInfo = useCallback((): void => {
    if (infoOpen) closeInfo()
    else openInfo()
  }, [infoOpen, closeInfo, openInfo])

  /**
   * Opening a discussion view closes 聊天信息: both claim the pane's right-hand
   * column, and stacking them would leave the transcript a sliver wide.
   */
  const openComments = useCallback(
    (message: Message): void => {
      closeInfo()
      openCommentsPanel(message)
    },
    [closeInfo, openCommentsPanel],
  )

  /**
   * 即时预览 (design doc §8.9) opens the reader as its own window, like the client:
   * the pane only hands over the link and the preview's words.
   */
  const openInstantView = useCallback(
    (preview: LinkPreview): void => {
      closeInfo()
      void invoke('web:open', {
        url: preview.url,
        ...(preview.title ? { title: preview.title } : {}),
        ...(preview.siteName ? { siteName: preview.siteName } : {}),
      }).catch((failure: unknown) => {
        useAppStore.getState().setError(errorMessage(failure))
      })
    },
    [closeInfo],
  )

  /**
   * Another conversation owns another discussion view or another 聊天信息 panel:
   * switching chats drops both at once (the panel belongs to the chat that opened it).
   */
  useEffect(() => {
    resetComments()
    resetInfo()
    setStickerSetId(null)
  }, [activeChatId, resetComments, resetInfo])

  /**
   * The open row can be in either list, or in the 预览会话 slot when it belongs to
   * no list at all. Reading only `chats` made an archived chat click open an empty
   * pane: `activeChatId` was set, the summary was not found, and the pane fell
   * back to the placeholder.
   */
  const chat = findChat({ chats, archivedChats, previewChats }, activeChatId)

  /**
   * 话题 (design doc §9.12). A forum opens on its topic list: `topicId` is null
   * until the reader picks one, and only then is a transcript fetched at all.
   */
  const isForum = chat?.forum === true
  const topicId = isForum ? activeTopicId : null
  /** Another conversation (or another topic) owns another pinned list. */
  useEffect(() => {
    resetPins()
  }, [activeChatId, topicId, resetPins])
  const topic =
    topicId === null
      ? null
      : (((activeChatId === null ? undefined : topicsByChat[activeChatId]) ?? []).find(
          (item) => item.id === topicId,
        ) ?? null)
  const topicsOpen = isForum && topicId === null
  /** 论坛展示方式: one call per forum open, learned from `supergroupFullInfo`. */
  useEffect(() => {
    if (!isForum || activeChatId === null || forumLayout !== undefined) return
    let cancelled = false
    void invoke('chats:forumLayout', { chatId: activeChatId })
      .then(({ layout }) => {
        if (!cancelled) useAppStore.getState().setForumLayout(activeChatId, layout)
      })
      .catch(() => {
        // A failed probe keeps the sidebar: it is the layout this client owns.
        if (!cancelled) useAppStore.getState().setForumLayout(activeChatId, 'sidebar')
      })
    return () => {
      cancelled = true
    }
  }, [isForum, activeChatId, forumLayout])

  /** 置顶消息: the chat's pin, or the open forum topic's own (design doc §9.12). */
  const { pinned, setPinnedMessage } = usePinnedMessage(activeChatId, topicId)
  /**
   * The cached page belongs to another topic: the pane shows a loading state until
   * `setHistory` replaces it. Rendering those rows would put one topic's messages
   * under another topic's title.
   */
  const transcriptStale =
    !topicsOpen && activeChatId !== null && (historyTopicByChat[activeChatId] ?? null) !== topicId

  /**
   * A forum opens on a topic (design doc §9.12): the conversation column is showing
   * its topic list, so the pane has to draw something. General (id 1) is the
   * official client's default; otherwise the first row the server returned.
   */
  useEffect(() => {
    if (!isForum || activeTopicId !== null || activeChatId === null) return
    const list = topicsByChat[activeChatId] ?? []
    const first = list.find((item) => item.isGeneral) ?? list[0]
    if (first) useAppStore.getState().setActiveTopic(first.id)
  }, [isForum, activeTopicId, activeChatId, topicsByChat])

  const {
    pendingLanding,
    anchorKnown,
    restoring,
    loadingHistory,
    located,
    loadingOlder,
    prefetchOlder,
    hasNewer,
    reload,
    loadOlder,
    loadNewer,
  } = useChatHistory(topicsOpen ? null : activeChatId, topicId)
  const messages = activeChatId ? (messagesByChat[activeChatId] ?? []) : []

  /**
   * 机器人首次会话 (§8.3): only a private chat whose first page is known empty
   * asks for bot info. The answer's description replaces the ordinary empty
   * state, and its 开始 button sends `/start` through `messageActions.send`.
   */
  const emptyPrivateChat =
    chat?.kind === 'private' &&
    chat.lastMessageAt === undefined &&
    !topicsOpen &&
    !transcriptStale &&
    !loadingHistory &&
    anchorKnown &&
    messages.length === 0
  const botStart = useBotStartInfo(chat?.id ?? null, emptyPrivateChat)

  useEffect(() => {
    if (activeChatId !== null && messages.length > 0) {
      useAppStore.getState().clearBotStartParameter(activeChatId)
    }
  }, [activeChatId, messages.length])

  /**
   * 机器人自定义键盘 (§8.3): the grid under the input belongs to the newest row of
   * the transcript that carries one, so a bot's keyboard survives the replies
   * sent with it. A one-time keyboard disappears once it was used, which
   * `usedKeyboard` records by chat and by carrying message — a newer keyboard
   * therefore shows up again.
   */
  // A flat scan from the end, so it stops at the first keyboard it finds; the
  // pane re-renders on store changes, not on scroll, so this stays cheap.
  const replyKeyboard = activeReplyKeyboard(messages)
  const [usedKeyboard, setUsedKeyboard] = useState<{ chatId: number; messageId: number } | null>(
    null,
  )
  const shownKeyboard =
    replyKeyboard !== null &&
    !(
      usedKeyboard !== null &&
      usedKeyboard.chatId === activeChatId &&
      usedKeyboard.messageId === replyKeyboard.messageId
    )
      ? replyKeyboard.keyboard
      : null

  /**
   * 在线 / 最后上线 belongs to a private chat's peer; a group or channel has nobody
   * to describe. The hook owns the fetch and the `evt:status` updates.
   */
  const peerStatus = usePeerStatus(chat?.kind === 'private' ? (chat.userId ?? null) : null)
  const seenUpToMessageId = seen && seen.chatId === activeChatId ? seen.messageId : null

  /**
   * A topic switch invalidates the "seen" report: the id belongs to the topic that
   * was on screen, and reporting it for the new one would mark the wrong rows read.
   */
  useEffect(() => {
    setSeen(null)
  }, [activeChatId, topicId])

  /** 已读上报 lives in its own hook (see `useMarkRead`). */
  useMarkRead(activeChatId, topicId, seenUpToMessageId)

  /**
   * "跳转到最新消息": replace an anchored window with the newest page (a no-op
   * when it already reaches the newest message), then let the list scroll to its
   * end through the per-chat jump signal. A failed reload does not scroll: the
   * reader gets the error bar and stays where they were.
   */
  const returnToLatest = useCallback(async (): Promise<void> => {
    if (activeChatId === null) return
    try {
      await loadLatestWindow(activeChatId, topicId)
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
      return
    }
    useAppStore.getState().requestJumpToLatest(activeChatId)
  }, [activeChatId, topicId])

  const replyToId = activeChatId ? (replyToByChat[activeChatId] ?? null) : null
  const replyTo = replyToId ? (messages.find((item) => item.id === replyToId) ?? null) : null
  const editingForChat = editing && editing.chatId === activeChatId ? editing : null
  const typing = activeChatId ? Boolean(typingByChat[activeChatId]) : false

  /**
   * 机器人强制回复 (§8.3): a bot can mark one row as the thing the next message
   * should answer. The pane offers it as the reply target once — the banner is
   * the composer's existing one — and remembers an explicit cancel, so dismissing
   * it does not make it come back on the next store change. A sent answer clears
   * it by itself: the outgoing row is newer than the marker (lib/forceReply.ts).
   */
  const forcedReply = activeForceReply(messages)
  const [cancelledReply, setCancelledReply] = useState<{
    chatId: number
    messageId: number
  } | null>(null)
  useEffect(() => {
    if (activeChatId === null || forcedReply === null) return
    if (replyToId !== null || editingForChat !== null) return
    if (
      cancelledReply !== null &&
      cancelledReply.chatId === activeChatId &&
      cancelledReply.messageId === forcedReply.messageId
    ) {
      return
    }
    useAppStore.getState().setReplyTo(activeChatId, forcedReply.messageId)
  }, [activeChatId, forcedReply, replyToId, editingForChat, cancelledReply])

  const isChannel = chat?.kind === 'channel'

  /**
   * Channel posting is an administrator right, and only the main process can ask
   * TDLib for it (it is not on the chat summary). Groups and private chats skip
   * the round trip entirely: they always keep the composer.
   */
  useEffect(() => {
    if (activeChatId === null || !isChannel) return
    if (postRights[activeChatId] !== undefined) return
    let cancelled = false
    void invoke('chats:canPost', { chatId: activeChatId })
      .then((allowed) => {
        if (!cancelled) setPostRights((current) => ({ ...current, [activeChatId]: allowed }))
      })
      .catch(() => {
        // Kept unknown on purpose: a failed lookup retries the next time the
        // channel opens, and the bar simply stays without the keyboard.
      })
    return () => {
      cancelled = true
    }
  }, [activeChatId, isChannel, postRights])

  const canPost = !isChannel || (activeChatId !== null && postRights[activeChatId] === true)
  /** A channel's composer is closed until the bar's keyboard button opens it. */
  const channelInputOpen = isChannel && channelInputChatId === activeChatId

  /**
   * Membership is not on the chat summary, so a channel's bar asks the adapter
   * once per chat. A failed lookup keeps the bar's 静音 face and retries the next
   * time the channel opens — the same rule as `postRights`.
   */
  useEffect(() => {
    if (activeChatId === null || !isChannel) return
    if (joinStates[activeChatId] !== undefined) return
    let cancelled = false
    void invoke('chats:joinState', { chatId: activeChatId })
      .then((state) => {
        if (!cancelled) setJoinStates((current) => ({ ...current, [activeChatId]: state }))
      })
      .catch(() => {
        // Kept unknown on purpose: the bar stays on 静音 and asks again later.
      })
    return () => {
      cancelled = true
    }
  }, [activeChatId, isChannel, joinStates])

  const joinState = activeChatId !== null ? joinStates[activeChatId] : undefined
  /** Until the adapter answers, the bar keeps its previous (静音) face. */
  const channelJoined = joinState?.joined ?? true

  /**
   * 加入频道: the bar's item while this account is not a subscriber (§9.9). A
   * public channel subscribes at once; a request-based one only files the
   * request, and the bar then reports it instead of offering it again.
   */
  const joinChannel = useCallback(async (): Promise<void> => {
    const chatId = activeChatId
    if (chatId === null || joinBusy) return
    setJoinBusy(true)
    try {
      const result = await invoke('chats:join', { chatId })
      if (result.requestSent) {
        setJoinRequested((current) => ({ ...current, [chatId]: true }))
        useAppStore.getState().setToast('已提交加入申请')
      } else if (result.joined) {
        const byRequest = joinStates[chatId]?.byRequest ?? false
        setJoinStates((current) => ({ ...current, [chatId]: { joined: true, byRequest } }))
        useAppStore.getState().setToast('已加入频道')
      }
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    } finally {
      setJoinBusy(false)
    }
  }, [activeChatId, joinBusy, joinStates])

  const toggleMute = useCallback(async (): Promise<void> => {
    if (!chat || muteBusy) return
    setMuteBusy(true)
    try {
      const updated = await invoke('chats:setMuted', { chatId: chat.id, muted: !chat.muted })
      useAppStore.getState().applyChatOps([{ op: 'upsert', chat: updated }])
      useAppStore.getState().setToast(updated.muted ? '已静音' : '已取消静音')
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    } finally {
      setMuteBusy(false)
    }
  }, [chat, muteBusy])

  const togglePinned = useCallback(async (): Promise<void> => {
    if (!chat || pinBusy) return
    setPinBusy(true)
    try {
      const updated = await invoke('chats:setPinned', { chatId: chat.id, pinned: !chat.pinned })
      useAppStore.getState().applyChatOps([{ op: 'upsert', chat: updated }])
      useAppStore.getState().setToast(updated.pinned ? '已置顶' : '已取消置顶')
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    } finally {
      setPinBusy(false)
    }
  }, [chat, pinBusy])

  /**
   * 清空聊天记录 removes this account's copy (the adapter sends `revoke: false`),
   * so the other members keep theirs — WeChat's meaning of the row. The transcript
   * is emptied in place rather than refetched: there is nothing left to fetch, and
   * an empty page must not be mistaken for a cold cache.
   */
  const clearHistory = useCallback(async (): Promise<void> => {
    if (activeChatId === null) return
    try {
      await invoke('chats:clearHistory', { chatId: activeChatId })
      useAppStore.getState().setHistory(activeChatId, [], false)
      useAppStore.getState().setToast('聊天记录已清空')
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    }
  }, [activeChatId])

  if (!chat || !activeChatId) return <NoChatPlaceholder />

  /**
   * The person a private chat is with: the one its header title describes. A group
   * has no single person, so its title stays plain and only its members' avatars
   * open a card.
   */
  const profileTargetUserId = chat.kind === 'private' ? (chat.userId ?? null) : null

  /**
   * 话题 (design doc §9.12): the transcript reads the same marker pair a flat chat
   * does, but inside a topic the pair belongs to the topic row — TDLib's chat-level
   * markers describe the General topic, so reading a topic never moved them and the
   * pane kept reporting "N 条新消息" over rows the topic row counted as read (and
   * left our own rows on 未读). The topic row falls back to the chat while the list
   * page does not carry it.
   */
  const readMarkers = transcriptReadMarkers(topic ?? chat)
  const actions = createMessageActions(activeChatId, topicId)

  const startBot = async (): Promise<void> => {
    if (startingBot) return
    setStartingBot(true)
    try {
      await actions.send(botStartText(botStartParametersByChat[activeChatId]), undefined)
    } catch (cause) {
      useAppStore.getState().setError(errorMessage(cause))
    } finally {
      setStartingBot(false)
    }
  }

  return (
    <main className={`wx-chat${comments.panel ? ' wx-chat--comments' : ''}`}>
      <ChatHeader
        title={topic !== null ? topic.title : chat.title}
        {...(topic !== null ? { subtitle: chat.title } : {})}
        typing={typing}
        peerStatus={peerStatus}
        infoOpen={infoOpen}
        onToggleInfo={toggleInfo}
        {...(profileTargetUserId !== null
          ? { onOpenProfile: () => openProfile(profileTargetUserId) }
          : {})}
      />

      {isForum && forumLayout === 'tabs' ? <TopicsTabs chat={chat} /> : null}

      {pinned ? (
        <PinnedBar
          pinned={pinned}
          onOpen={openPins}
          onUnpin={() => {
            void setPinnedMessage(null)
          }}
        />
      ) : null}

      {topicsOpen ? (
        // No topic chosen yet (the conversation column is loading the list).
        <div className="wx-chat__topics-veil" />
      ) : transcriptStale ? (
        <LoadingPlaceholder restoring={false} />
      ) : loadingHistory && messages.length === 0 ? (
        <LoadingPlaceholder restoring={restoring} />
      ) : !anchorKnown ? (
        <AnchorPendingPlaceholder />
      ) : messages.length === 0 ? (
        botStart.checking || botStart.isBot ? (
          <BotStartPlaceholder
            chatId={activeChatId}
            title={chat.title}
            {...(chat.avatarUrl === undefined ? {} : { avatarUrl: chat.avatarUrl })}
            description={botStart.description}
            checking={botStart.checking}
            busy={startingBot}
            onStart={() => void startBot()}
          />
        ) : (
          <EmptyTranscriptPlaceholder
            onReload={reload}
            // A topic's emptiness is its own: a brand-new one is empty while the
            // chat around it has messages.
            unsynced={(topic !== null ? topic.lastMessageAt : chat.lastMessageAt) !== undefined}
          />
        )
      ) : (
        <MessageList
          key={`${activeChatId}:${topicId ?? 0}`}
          chat={chat}
          messages={messages}
          hasMore={Boolean(hasMoreByChat[activeChatId])}
          hasNewer={hasNewer}
          loadingOlder={loadingOlder}
          onLoadNewer={() => {
            void loadNewer()
          }}
          onReturnToLatest={returnToLatest}
          landing={pendingLanding?.chatId === activeChatId ? pendingLanding.position : null}
          located={located?.chatId === activeChatId ? located.messageId : null}
          unreadMarker={
            topic !== null
              ? topicUnreadMarker(topic)
              : unreadMarkers[activeChatId]?.unread
                ? (unreadMarkers[activeChatId] ?? null)
                : null
          }
          readInboxMessageId={readMarkers.inboxMessageId}
          readOutboxMessageId={readMarkers.outboxMessageId}
          onSeenUpToChange={(messageId) =>
            setSeen(messageId === null ? null : { chatId: activeChatId, messageId })
          }
          onLoadOlder={loadOlder}
          onPrefetchOlder={prefetchOlder}
          canReply={canPost}
          onReply={(message) => {
            useAppStore.getState().setReplyTo(activeChatId, message.id)
            // A channel replies through its composer, which the bar keeps closed
            // until the keyboard switch is pressed.
            if (isChannel) setChannelInputChatId(activeChatId)
          }}
          onEdit={(message) =>
            useAppStore.getState().setEditing({
              chatId: activeChatId,
              messageId: message.id,
              text: message.text,
              ...(editTargetOf(message) === 'caption' ? { caption: true } : {}),
            })
          }
          onDelete={(message, forBoth) => setDeleting({ message, forBoth })}
          onForward={setForwarding}
          onCopy={actions.copy}
          onOpenComments={openComments}
          onOpenInstantView={openInstantView}
          onOpenStickerSet={setStickerSetId}
          onOpenProfile={openProfile}
          /**
           * A `/command` in the transcript runs it: the same send path a typed
           * message takes, so an anchored window returns to the newest page first.
           */
          onBotCommand={(command) => {
            void actions.send(command, undefined)
          }}
          onResend={(message) => {
            void actions.resend(message)
          }}
          onCancelSend={(message) => {
            void actions.cancelSend(message)
          }}
          onTranscribe={(message) => {
            void actions.transcribe(message)
          }}
          pinnedMessageId={pinned?.messageId ?? null}
          onTogglePin={(message) => {
            void setPinnedMessage(pinned?.messageId === message.id ? null : message.id)
          }}
        />
      )}

      {topic?.isClosed ? (
        // 已关闭话题 keeps its transcript but takes the composer's slot: only the
        // topic's creator and the group's administrators may still post.
        <div className="wx-chat__topic-closed">此话题已关闭，只有创建者和管理员可以继续发言</div>
      ) : !topicsOpen && (!isChannel || (canPost && channelInputOpen)) ? (
        <Composer
          chatId={activeChatId}
          isPrivateChat={chat.kind === 'private'}
          topicId={topicId}
          replyTo={replyTo}
          editing={editingForChat}
          onSend={actions.send}
          onSaveEdit={(messageId, text) =>
            actions.saveEdit(messageId, text, editingForChat?.caption === true)
          }
          onCancelReply={() => {
            // Dismissing a bot's 强制回复 must not bring it back on the next render.
            if (forcedReply !== null && replyToId === forcedReply.messageId) {
              setCancelledReply({ chatId: activeChatId, messageId: forcedReply.messageId })
            }
            useAppStore.getState().setReplyTo(activeChatId, null)
          }}
          onCancelEdit={() => useAppStore.getState().setEditing(null)}
          {...(forcedReply ? { forceReply: forcedReply } : {})}
          onSendInline={actions.sendInline}
          {...(shownKeyboard ? { replyKeyboard: shownKeyboard } : {})}
          onKeyboardUsed={() => {
            if (replyKeyboard?.keyboard.oneTime) {
              setUsedKeyboard({ chatId: activeChatId, messageId: replyKeyboard.messageId })
            }
          }}
          onOpenWebApp={async (url, buttonText) => {
            // The key belongs to the bot that sent it: a keyboard can sit in a
            // group, where the chat's own user id is not the bot's (§9.4).
            const botUserId = replyKeyboard?.senderId ?? 0
            if (botUserId <= 0) {
              useAppStore.getState().setToast('这个按钮不属于机器人')
              return
            }
            await invoke('miniapp:open', {
              source: 'keyboard',
              chatId: activeChatId,
              botUserId,
              url,
              buttonText,
            })
          }}
          {...(isChannel ? { onCollapse: () => setChannelInputChatId(null) } : {})}
        />
      ) : (
        // A channel's bottom edge is WeChat's 服务号 card instead of a composer:
        // 静音 always, and the keyboard switch only when posting is allowed.
        <ChannelBar
          muted={chat.muted}
          canPost={canPost}
          joined={channelJoined}
          joinByRequest={joinState?.byRequest ?? false}
          joinRequested={activeChatId !== null && Boolean(joinRequested[activeChatId])}
          joinBusy={joinBusy}
          busy={muteBusy}
          onJoin={() => {
            void joinChannel()
          }}
          onToggleMute={() => {
            void toggleMute()
          }}
          onOpenInput={() => setChannelInputChatId(activeChatId)}
        />
      )}

      {info.panel ? (
        <ChatInfoPanel
          chat={chat}
          open={info.isOpen}
          muting={muteBusy}
          pinning={pinBusy}
          onToggleMuted={() => {
            void toggleMute()
          }}
          onTogglePinned={() => {
            void togglePinned()
          }}
          onOpenProfile={openProfile}
          onRequestClear={() => setClearConfirm(true)}
          onClose={closeInfo}
          onLocate={(messageId) => {
            closeInfo()
            useAppStore.getState().requestLocate(chat.id, messageId)
          }}
        />
      ) : null}

      {comments.panel ? (
        <CommentPanel
          /**
           * The panel's page and scroll state belong to one thread. Opening another
           * post while this one is mounted swaps the value in place; without the key
           * React reuses the panel and its rows (measured: 37 + 30 rows of two
           * different threads in one list).
           */
          key={commentKey(comments.panel.value.chatId, comments.panel.value.id)}
          /* The live store row, not the snapshot taken on open: posting a comment
             patches `interaction.comments` through an `interaction` op, and the
             panel's header follows it. */
          message={
            messages.find((item) => item.id === comments.panel?.value.id) ?? comments.panel.value
          }
          open={comments.isOpen}
          onClose={closeComments}
          onOpenStickerSet={setStickerSetId}
        />
      ) : null}

      {pinsPage.panel ? (
        <PinnedPanel
          /* Not `${chat.id}:${topicId}` — that is MessageList's sibling key. */
          key={`pinned:${chat.id}:${topicId ?? 0}`}
          chat={chat}
          topicId={topicId}
          open={pinsOpen}
          onClose={closePins}
          onPick={(message) => {
            closePins()
            useAppStore.getState().requestLocate(chat.id, message.id)
          }}
          onOpenComments={openComments}
          onOpenStickerSet={setStickerSetId}
        />
      ) : null}

      {profileUserId !== null ? (
        <ProfileCard
          key={profileUserId}
          userId={profileUserId}
          {...(activeChatId === null ? {} : { chatId: activeChatId })}
          onClose={() => setProfileUserId(null)}
        />
      ) : null}

      {stickerSetId !== null ? (
        <StickerSetBox setId={stickerSetId} onClose={() => setStickerSetId(null)} />
      ) : null}

      {forwarding ? (
        <ForwardDialog
          chats={chats}
          disabledChatId={forwarding.chatId}
          onForward={(toChatId) => {
            const message = forwarding
            setForwarding(null)
            void actions.forward(message, toChatId)
          }}
          onClose={() => setForwarding(null)}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={deleting.forBoth ? '撤回这条消息？' : '删除这条消息？'}
          description={
            deleting.forBoth
              ? '会同时从所有设备删除（for both sides）。'
              : '只会从当前设备删除，对方仍能看到。'
          }
          confirmLabel={deleting.forBoth ? '撤回' : '删除'}
          danger
          onConfirm={() => {
            const pending = deleting
            setDeleting(null)
            void actions.removeMessage(pending.message, pending.forBoth)
          }}
          onCancel={() => setDeleting(null)}
        />
      ) : null}

      {clearConfirm ? (
        <ConfirmDialog
          title="清空聊天记录？"
          description="将删除此聊天中你可见的全部消息，其他成员不受影响。"
          confirmLabel="清空"
          danger
          onConfirm={() => {
            setClearConfirm(false)
            void clearHistory()
          }}
          onCancel={() => setClearConfirm(false)}
        />
      ) : null}
    </main>
  )
}
