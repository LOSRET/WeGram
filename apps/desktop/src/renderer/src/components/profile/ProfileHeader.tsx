import { anchorOf, type PopupAnchor } from '../../lib/popupPlacement'
import { Avatar } from '../Avatar'
import { BellIcon, BellOffIcon, MessageIcon, MoreDotsIcon, PhoneIcon } from './ProfileIcons'

interface ProfileHeaderProps {
  avatarUrl?: string
  title: string
  userId: number
  /** 在线 / 最后上线; absent while TDLib has no answer. */
  statusText?: string | null
  muted: boolean
  messageBusy: boolean
  muteBusy: boolean
  moreOpen: boolean
  onMessage: () => void
  onToggleMute: () => void
  onCall: () => void
  onOpenMore: (anchor: PopupAnchor) => void
}

/**
 * Avatar, name and status over the four-tile action row of the Telegram profile
 * sheet. It owns no data; every tile reports to ProfileCard.
 */
export function ProfileHeader({
  avatarUrl,
  title,
  userId,
  statusText,
  muted,
  messageBusy,
  muteBusy,
  moreOpen,
  onMessage,
  onToggleMute,
  onCall,
  onOpenMore,
}: ProfileHeaderProps) {
  return (
    <>
      <header className="wx-profile__head">
        {/* Kept for assistive tech; the screenshot has no visible heading row. */}
        <h2 className="wx-profile__heading wx-profile__sr-only">详细资料</h2>
        <div className="wx-profile__identity">
          <Avatar
            className="wx-avatar wx-profile__avatar"
            url={avatarUrl}
            name={title}
            colorId={userId}
          />
          <div className="wx-profile__names">
            <h3 className="wx-profile__name">{title}</h3>
            {statusText ? <p className="wx-profile__status">{statusText}</p> : null}
          </div>
        </div>
      </header>

      <div className="wx-profile__actions" role="group" aria-label="资料操作">
        <button
          type="button"
          className="wx-profile__tile"
          onClick={onMessage}
          disabled={messageBusy}
        >
          <MessageIcon className="wx-profile__tile-icon" />
          <span className="wx-profile__tile-label">消息</span>
        </button>
        <button
          type="button"
          className={`wx-profile__tile${muted ? ' wx-profile__tile--active' : ''}`}
          onClick={onToggleMute}
          disabled={muteBusy}
          aria-pressed={muted}
        >
          {muted ? (
            <BellOffIcon className="wx-profile__tile-icon" />
          ) : (
            <BellIcon className="wx-profile__tile-icon" />
          )}
          <span className="wx-profile__tile-label">{muted ? '取消静音' : '静音'}</span>
        </button>
        <button type="button" className="wx-profile__tile" onClick={onCall}>
          <PhoneIcon className="wx-profile__tile-icon" />
          <span className="wx-profile__tile-label">通话</span>
        </button>
        <button
          type="button"
          className={`wx-profile__tile${moreOpen ? ' wx-profile__tile--active' : ''}`}
          onClick={(event) => onOpenMore(anchorOf(event.currentTarget.getBoundingClientRect()))}
          aria-haspopup="menu"
          aria-expanded={moreOpen}
        >
          <MoreDotsIcon className="wx-profile__tile-icon" />
          <span className="wx-profile__tile-label">更多</span>
        </button>
      </div>
    </>
  )
}
