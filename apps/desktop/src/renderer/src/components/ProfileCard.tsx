import type { ChatSummary, UserProfile } from '@wegram/protocol'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { copyText } from '../lib/clipboard'
import { errorMessage, invoke } from '../lib/ipc'
import type { MentionTarget } from '../lib/mention'
import { activateChat } from '../lib/openChat'
import { openMention } from '../lib/openMention'
import { formatPeerStatus } from '../lib/presence'
import { profileCapabilities } from '../lib/profileActions'
import type { PopupAnchor } from '../lib/popupPlacement'
import { useAppStore } from '../store/useAppStore'
import { usePeerStatus } from './chat-pane/usePeerStatus'
import { Modal } from './Modal'
import { ProfileDetails } from './profile/ProfileDetails'
import { ProfileHeader } from './profile/ProfileHeader'
import { ProfileMenu, type ProfileMenuItem } from './profile/ProfileMenu'
import {
  AddContactIcon,
  BlockUserIcon,
  CloseIcon,
  CopyIcon,
  EditIcon,
  ReportIcon,
  TrashIcon,
} from './profile/ProfileIcons'

interface ProfileCardProps {
  userId: number
  /**
   * The conversation the card was opened from, when there was one. A bot's
   * Web App menu uses it as `openWebApp.chat_id`, so the page's init data names
   * the chat the reader was in (design doc §9.4.1).
   */
  chatId?: number
  /**
   * 消息 from 通讯录: the shell has to switch its 通讯录 section to 聊天 after the
   * private chat is resolved. Cards opened inside the shell's chat section omit it
   * and ProfileCard activates the chat itself.
   */
  onOpenChat?: (userId: number) => void
  /** Existing shell copy for features without a backend (通话还没有接入). */
  onUnavailable?: (label: string) => void
  onClose: () => void
}

/**
 * 资料卡: the Telegram-style person sheet behind a private chat's title, a message
 * avatar, a 聊天信息 member face and 通讯录's 更多资料.
 *
 * This component owns the data and writes: one `users:profile` read, the live
 * `users:status` answer, 共同群聊 on demand, 备注 / 联系人 / 拉黑 / 举报 and the
 * Mini App menu. `components/profile/` draws it. The 更多 menu only lists actions
 * this client actually implements; screenshot-only actions with no backend are
 * deliberately absent (design doc §9.9).
 */
export function ProfileCard({
  userId,
  chatId,
  onOpenChat,
  onUnavailable,
  onClose,
}: ProfileCardProps) {
  const userAvatars = useAppStore((state) => state.userAvatars)
  const chats = useAppStore((state) => state.chats)
  const archivedChats = useAppStore((state) => state.archivedChats)
  const previewChats = useAppStore((state) => state.previewChats)
  const closeRef = useRef(onClose)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [busy, setBusy] = useState(false)
  const [messageBusy, setMessageBusy] = useState(false)
  const [muteBusy, setMuteBusy] = useState(false)
  const [editingNote, setEditingNote] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  /** 共同群聊: opened rows are fetched once and kept for this card's lifetime. */
  const [commonOpen, setCommonOpen] = useState(false)
  const [commonChats, setCommonChats] = useState<ChatSummary[] | null>(null)
  /** 更多: its anchor rectangle while open, null while closed. */
  const [moreAnchor, setMoreAnchor] = useState<PopupAnchor | null>(null)
  const status = usePeerStatus(userId)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    let cancelled = false
    void invoke('users:profile', { userId })
      .then((next) => {
        if (!cancelled) setProfile(next)
      })
      .catch((error) => {
        if (cancelled) return
        useAppStore.getState().setError(errorMessage(error))
        closeRef.current()
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  /** Every write answers the refreshed card: no field is patched locally. */
  const apply = useCallback((next: UserProfile) => {
    setProfile(next)
    setBusy(false)
  }, [])

  const fail = useCallback((error: unknown) => {
    useAppStore.getState().setError(errorMessage(error))
    setBusy(false)
  }, [])

  const privateChat = useMemo(
    () =>
      [...chats, ...archivedChats, ...previewChats].find(
        (chat) => chat.kind === 'private' && chat.userId === userId,
      ) ?? null,
    [archivedChats, chats, previewChats, userId],
  )
  const capabilities = useMemo(() => (profile ? profileCapabilities(profile) : null), [profile])
  const statusText = status ? formatPeerStatus(status, Date.now()) : null
  const avatarUrl = profile?.avatarUrl ?? privateChat?.avatarUrl ?? userAvatars[userId]

  /**
   * Resolve the private chat without switching the view. A contact never messaged
   * has no chat row yet; TDLib's `createPrivateChat(force: false)` returns the one
   * row without sending anything. The fresh store read avoids a stale closure
   * after another tile just created it.
   */
  const ensurePrivateChat = useCallback(async (): Promise<ChatSummary> => {
    const store = useAppStore.getState()
    const loaded = [...store.chats, ...store.archivedChats, ...store.previewChats].find(
      (chat) => chat.kind === 'private' && chat.userId === userId,
    )
    if (loaded) return loaded
    const chat = await invoke('chats:openPrivate', { userId })
    store.applyChatOps([{ op: 'upsert', chat }])
    return chat
  }, [userId])

  const openChat = async (): Promise<void> => {
    if (!profile || messageBusy) return
    if (onOpenChat) {
      onOpenChat(userId)
      onClose()
      return
    }
    setMessageBusy(true)
    try {
      const chat = await ensurePrivateChat()
      if (useAppStore.getState().activeChatId !== chat.id) activateChat(chat)
      onClose()
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    } finally {
      setMessageBusy(false)
    }
  }

  const toggleMute = async (): Promise<void> => {
    if (muteBusy) return
    setMuteBusy(true)
    try {
      const chat = await ensurePrivateChat()
      const updated = await invoke('chats:setMuted', {
        chatId: chat.id,
        muted: !chat.muted,
      })
      useAppStore.getState().applyChatOps([{ op: 'upsert', chat: updated }])
      useAppStore.getState().setToast(updated.muted ? '已静音' : '已取消静音')
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    } finally {
      setMuteBusy(false)
    }
  }

  const saveNote = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      apply(await invoke('users:setNote', { userId, note: noteDraft }))
      setEditingNote(false)
    } catch (error) {
      fail(error)
    }
  }

  const toggleContact = async (): Promise<void> => {
    if (!profile || busy) return
    setBusy(true)
    try {
      apply(await invoke('users:setContact', { userId, contact: !profile.isContact }))
      useAppStore.getState().setToast(profile.isContact ? '已删除联系人' : '已添加为联系人')
    } catch (error) {
      fail(error)
    }
  }

  const toggleBlocked = async (): Promise<void> => {
    if (!profile || busy) return
    setBusy(true)
    try {
      apply(await invoke('users:setBlocked', { userId, blocked: !profile.blocked }))
      useAppStore.getState().setToast(profile.blocked ? '已取消屏蔽' : '已屏蔽')
    } catch (error) {
      fail(error)
    }
  }

  const startNoteEdit = (): void => {
    setNoteDraft(profile?.note ?? '')
    setEditingNote(true)
  }

  /** 共同群聊: one page (the card shows the count it already has as the header). */
  const toggleCommonChats = async (): Promise<void> => {
    if (commonChats !== null) {
      setCommonOpen((open) => !open)
      return
    }
    setCommonOpen(true)
    try {
      setCommonChats(await invoke('users:commonChats', { userId, limit: 50 }))
    } catch (error) {
      // Collapse rather than leave the row spinning: the next tap retries.
      setCommonOpen(false)
      setCommonChats(null)
      useAppStore.getState().setError(errorMessage(error))
    }
  }

  const copyUsername = async (): Promise<void> => {
    if (!profile?.username) return
    try {
      await copyText(`@${profile.username}`)
      useAppStore.getState().setToast('已复制用户名')
    } catch (error) {
      useAppStore.getState().setError(errorMessage(error))
    }
  }

  const openReport = (): void => {
    void invoke('report:open', { kind: 'user', userId }).catch((failure: unknown) =>
      useAppStore.getState().setError(errorMessage(failure)),
    )
  }

  /**
   * 菜单: a bot's `botMenuButton` is a Mini App, not a browser link (design doc
   * §9.4). `miniapp:open` resolves the signed URL in main; the sheet closes so
   * the Mini App window is not opened behind it.
   */
  const openBotMenu = async (): Promise<void> => {
    const menu = profile?.bot?.menu
    if (!menu || busy) return
    setBusy(true)
    try {
      await invoke('miniapp:open', {
        source: 'menu',
        botUserId: userId,
        url: menu.url,
        buttonText: menu.text,
        ...(chatId === undefined ? {} : { chatId }),
      })
      onClose()
    } catch (error) {
      fail(error)
    }
  }

  const showCallUnavailable = (): void => {
    if (onUnavailable) onUnavailable('通话')
    else useAppStore.getState().setToast('通话还没有接入')
  }

  const handleEscape = (): void => {
    if (editingNote) setEditingNote(false)
    else if (moreAnchor) setMoreAnchor(null)
    else onClose()
  }

  const openMentionFromBio = (target: MentionTarget): void => {
    onClose()
    openMention(target)
  }

  const menuGroups: ProfileMenuItem[][] = []
  if (profile && capabilities) {
    const primary: ProfileMenuItem[] = []
    if (capabilities.addContact) {
      primary.push({
        key: 'add-contact',
        label: '添加为联系人',
        icon: <AddContactIcon size={18} />,
        disabled: busy,
        onSelect: () => void toggleContact(),
      })
    }
    if (capabilities.editNote) {
      primary.push({
        key: 'edit-note',
        label: '编辑备注',
        icon: <EditIcon size={18} />,
        onSelect: startNoteEdit,
      })
    }
    if (capabilities.copyUsername) {
      primary.push({
        key: 'copy-username',
        label: '复制用户名',
        icon: <CopyIcon size={18} />,
        onSelect: () => void copyUsername(),
      })
    }
    if (primary.length > 0) menuGroups.push(primary)

    const safety: ProfileMenuItem[] = []
    if (capabilities.block) {
      safety.push({
        key: 'block',
        label: profile.blocked ? '取消屏蔽' : '屏蔽此用户',
        icon: <BlockUserIcon size={18} />,
        disabled: busy,
        onSelect: () => void toggleBlocked(),
      })
    }
    if (capabilities.report) {
      safety.push({
        key: 'report',
        label: '举报',
        icon: <ReportIcon size={18} />,
        onSelect: openReport,
      })
    }
    if (safety.length > 0) menuGroups.push(safety)

    if (capabilities.deleteContact) {
      menuGroups.push([
        {
          key: 'delete-contact',
          label: '删除联系人信息',
          icon: <TrashIcon size={18} />,
          danger: true,
          disabled: busy,
          onSelect: () => void toggleContact(),
        },
      ])
    }
  }

  return (
    <Modal className="wx-profile" label="详细资料" onClose={onClose} onEscape={handleEscape}>
      <div className="wx-profile__scroll">
        {profile && capabilities ? (
          <>
            <ProfileHeader
              avatarUrl={avatarUrl}
              title={profile.title}
              userId={profile.userId}
              statusText={statusText}
              muted={privateChat?.muted ?? false}
              messageBusy={messageBusy}
              muteBusy={muteBusy}
              moreOpen={moreAnchor !== null}
              onMessage={() => void openChat()}
              onToggleMute={() => void toggleMute()}
              onCall={showCallUnavailable}
              onOpenMore={setMoreAnchor}
            />

            <ProfileDetails
              profile={profile}
              capabilities={capabilities}
              editingNote={editingNote}
              noteDraft={noteDraft}
              savingNote={busy}
              onNoteDraftChange={setNoteDraft}
              onStartNoteEdit={startNoteEdit}
              onSaveNote={() => void saveNote()}
              onCancelNoteEdit={() => setEditingNote(false)}
              commonOpen={commonOpen}
              commonChats={commonChats}
              onToggleCommonChats={() => void toggleCommonChats()}
              onOpenCommonChat={(chat) => {
                activateChat(chat)
                onClose()
              }}
              botBusy={busy}
              onOpenBotMenu={() => void openBotMenu()}
              onOpenMention={openMentionFromBio}
            />

            <div className="wx-profile__action-list">
              {!profile.bot && capabilities.addContact ? (
                <button
                  type="button"
                  className="wx-profile__action"
                  disabled={busy}
                  onClick={() => void toggleContact()}
                >
                  <AddContactIcon size={20} />
                  <span>添加为联系人</span>
                </button>
              ) : null}
              {!profile.bot && capabilities.deleteContact ? (
                <button
                  type="button"
                  className="wx-profile__action wx-profile__action--danger"
                  disabled={busy}
                  onClick={() => void toggleContact()}
                >
                  <TrashIcon size={20} />
                  <span>删除联系人信息</span>
                </button>
              ) : null}
              {capabilities.block ? (
                <button
                  type="button"
                  className={`wx-profile__action${profile.blocked ? '' : ' wx-profile__action--danger'}`}
                  disabled={busy}
                  onClick={() => void toggleBlocked()}
                >
                  <BlockUserIcon size={20} />
                  <span>{profile.blocked ? '取消屏蔽' : '屏蔽此用户'}</span>
                </button>
              ) : null}
              {capabilities.report ? (
                <button
                  type="button"
                  className="wx-profile__action wx-profile__action--danger"
                  onClick={openReport}
                >
                  <ReportIcon size={20} />
                  <span>举报</span>
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <div className="wx-profile__state" role="status">
            正在读取资料…
          </div>
        )}
      </div>

      <button type="button" className="wx-profile__close" title="关闭" onClick={onClose}>
        <CloseIcon size={20} />
      </button>

      {moreAnchor && profile && capabilities ? (
        <>
          <div
            className="wx-profile__scrim"
            aria-hidden="true"
            onClick={() => setMoreAnchor(null)}
          />
          <ProfileMenu
            anchor={moreAnchor}
            groups={menuGroups}
            onClose={() => setMoreAnchor(null)}
          />
        </>
      ) : null}
    </Modal>
  )
}
