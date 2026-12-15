import type { ChatSummary, UserProfile } from '@wegram/protocol'

import { formatPhone } from '../../lib/format'
import type { MentionTarget } from '../../lib/mention'
import type { ProfileCapabilities } from '../../lib/profileActions'
import { Avatar } from '../Avatar'
import { ChevronRightIcon } from '../Icon'
import { RichText } from '../RichText'
import {
  AddContactIcon,
  AtIcon,
  EditIcon,
  InfoIcon,
  MessageIcon,
  MoreDotsIcon,
  PhoneIcon,
  UsersIcon,
} from './ProfileIcons'

interface ProfileDetailsProps {
  profile: UserProfile
  capabilities: ProfileCapabilities
  editingNote: boolean
  noteDraft: string
  savingNote: boolean
  onNoteDraftChange: (value: string) => void
  onStartNoteEdit: () => void
  onSaveNote: () => void
  onCancelNoteEdit: () => void
  commonOpen: boolean
  commonChats: ChatSummary[] | null
  onToggleCommonChats: () => void
  onOpenCommonChat: (chat: ChatSummary) => void
  botBusy: boolean
  onOpenBotMenu: () => void
  onOpenMention: (target: MentionTarget) => void
}

/**
 * The rows below the action tiles: real profile facts, 共同群聊 on demand, 备注's
 * inline editor and a bot's own 简介 / 命令 / 菜单. Every value is what
 * `users:profile` answered; the sheet never invents a media count or a grant.
 */
export function ProfileDetails({
  profile,
  capabilities,
  editingNote,
  noteDraft,
  savingNote,
  onNoteDraftChange,
  onStartNoteEdit,
  onSaveNote,
  onCancelNoteEdit,
  commonOpen,
  commonChats,
  onToggleCommonChats,
  onOpenCommonChat,
  botBusy,
  onOpenBotMenu,
  onOpenMention,
}: ProfileDetailsProps) {
  const botAbout = profile.bot
    ? (profile.bot.shortDescription ?? profile.bot.description ?? '')
    : ''
  const showNote = !profile.bot

  return (
    <div className="wx-profile__details">
      <section className="wx-profile__section" aria-label="联系信息">
        {showNote ? (
          <div className="wx-profile__row">
            <span className="wx-profile__row-icon">
              <PhoneIcon size={20} />
            </span>
            <span className="wx-profile__row-body">
              <span className="wx-profile__label">手机</span>
              <span
                className={`wx-profile__value${profile.phone ? '' : ' wx-profile__value--muted'}`}
              >
                {profile.phone ? formatPhone(profile.phone) : '未公开'}
              </span>
            </span>
          </div>
        ) : null}

        <div className="wx-profile__row">
          <span className="wx-profile__row-icon">
            <AtIcon size={20} />
          </span>
          <span className="wx-profile__row-body">
            <span className="wx-profile__label">Telegram号</span>
            <span
              className={`wx-profile__value${profile.username ? '' : ' wx-profile__value--muted'}`}
            >
              {profile.username ? `@${profile.username}` : '未设置'}
            </span>
          </span>
        </div>

        {profile.commonChats > 0 ? (
          <button
            type="button"
            className="wx-profile__row wx-profile__row--button"
            aria-expanded={commonOpen}
            onClick={onToggleCommonChats}
          >
            <span className="wx-profile__row-icon">
              <UsersIcon size={20} />
            </span>
            <span className="wx-profile__row-body">
              <span className="wx-profile__label">共同群聊</span>
              <span className="wx-profile__value">{profile.commonChats} 个</span>
            </span>
            <ChevronRightIcon
              size={13}
              className={`wx-profile__row-chevron${commonOpen ? ' wx-profile__row-chevron--open' : ''}`}
            />
          </button>
        ) : null}

        {commonOpen && profile.commonChats > 0 ? (
          <div className="wx-profile__common" aria-label="共同群聊">
            {commonChats === null ? (
              <p className="wx-profile__loading wx-profile__loading--inline">正在读取共同群聊…</p>
            ) : commonChats.length === 0 ? (
              <p className="wx-profile__loading wx-profile__loading--inline">没有共同群聊</p>
            ) : (
              commonChats.map((chat) => (
                <button
                  key={chat.id}
                  type="button"
                  className="wx-profile__chat"
                  onClick={() => onOpenCommonChat(chat)}
                >
                  <Avatar
                    className="wx-avatar wx-profile__chat-avatar"
                    url={chat.avatarUrl}
                    name={chat.title}
                    colorId={chat.id}
                  />
                  <span className="wx-profile__chat-title">{chat.title}</span>
                  <ChevronRightIcon size={11} className="wx-profile__chat-chevron" />
                </button>
              ))
            )}
          </div>
        ) : null}
      </section>

      {profile.bot && botAbout ? (
        <section className="wx-profile__section" aria-label="机器人简介">
          <div className="wx-profile__row wx-profile__row--stack">
            <span className="wx-profile__row-icon">
              <InfoIcon size={20} />
            </span>
            <span className="wx-profile__row-body">
              <span className="wx-profile__label">简介</span>
              <span className="wx-profile__value wx-profile__bio">{botAbout}</span>
            </span>
          </div>
        </section>
      ) : null}

      {!profile.bot && profile.bio ? (
        <section className="wx-profile__section" aria-label="简介">
          <div className="wx-profile__row wx-profile__row--stack">
            <span className="wx-profile__row-icon">
              <InfoIcon size={20} />
            </span>
            <span className="wx-profile__row-body">
              <span className="wx-profile__label">简介</span>
              <span className="wx-profile__value wx-profile__bio">
                <RichText
                  text={profile.bio}
                  entities={profile.bioEntities}
                  onMention={onOpenMention}
                />
              </span>
            </span>
          </div>
        </section>
      ) : null}

      {showNote ? (
        <section className="wx-profile__section" aria-label="备注">
          {editingNote ? (
            <div className="wx-profile__row wx-profile__row--stack">
              <span className="wx-profile__row-icon">
                <EditIcon size={20} />
              </span>
              <div className="wx-profile__row-body">
                <label className="wx-profile__label" htmlFor="wx-profile-note">
                  备注
                </label>
                <div className="wx-profile__note-editor">
                  <input
                    id="wx-profile-note"
                    className="wx-profile__note-input"
                    value={noteDraft}
                    autoFocus
                    maxLength={1000}
                    placeholder="添加备注名"
                    onChange={(event) => onNoteDraftChange(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        onSaveNote()
                      }
                      if (event.key === 'Escape') onCancelNoteEdit()
                    }}
                  />
                  <button
                    type="button"
                    className="wx-profile__link"
                    disabled={savingNote}
                    onClick={onSaveNote}
                  >
                    {savingNote ? '保存中…' : '保存'}
                  </button>
                  <button
                    type="button"
                    className="wx-profile__link wx-profile__link--quiet"
                    disabled={savingNote}
                    onClick={onCancelNoteEdit}
                  >
                    取消
                  </button>
                </div>
              </div>
            </div>
          ) : capabilities.editNote ? (
            <button
              type="button"
              className="wx-profile__row wx-profile__row--button"
              onClick={onStartNoteEdit}
            >
              <span className="wx-profile__row-icon">
                <EditIcon size={20} />
              </span>
              <span className="wx-profile__row-body">
                <span className="wx-profile__label">备注</span>
                <span
                  className={`wx-profile__value${profile.note ? '' : ' wx-profile__value--accent'}`}
                >
                  {profile.note ?? '添加备注'}
                </span>
              </span>
            </button>
          ) : (
            <div className="wx-profile__row">
              <span className="wx-profile__row-icon">
                <AddContactIcon size={20} />
              </span>
              <span className="wx-profile__row-body">
                <span className="wx-profile__label">备注</span>
                <span className="wx-profile__value wx-profile__value--muted">
                  添加为联系人后可写备注
                </span>
              </span>
            </div>
          )}
        </section>
      ) : null}

      {profile.bot && profile.bot.commands.length > 0 ? (
        <section className="wx-profile__section" aria-label="机器人命令">
          <div className="wx-profile__row wx-profile__row--stack">
            <span className="wx-profile__row-icon">
              <MessageIcon size={19} />
            </span>
            <div className="wx-profile__row-body">
              <span className="wx-profile__label">命令</span>
              <ul className="wx-profile__commands">
                {profile.bot.commands.map((command) => (
                  <li className="wx-profile__command" key={command.command}>
                    <code className="wx-profile__command-name">/{command.command}</code>
                    {command.description ? (
                      <span className="wx-profile__command-text">{command.description}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : null}

      {profile.bot?.menu ? (
        <section className="wx-profile__section" aria-label="机器人菜单">
          <button
            type="button"
            className="wx-profile__row wx-profile__row--button"
            disabled={botBusy}
            onClick={onOpenBotMenu}
          >
            <span className="wx-profile__row-icon">
              <MoreDotsIcon size={20} />
            </span>
            <span className="wx-profile__row-body">
              <span className="wx-profile__label">菜单</span>
              <span className="wx-profile__value wx-profile__value--accent">
                {profile.bot.menu.text}
              </span>
            </span>
            <ChevronRightIcon size={13} className="wx-profile__row-chevron" />
          </button>
        </section>
      ) : null}
    </div>
  )
}
