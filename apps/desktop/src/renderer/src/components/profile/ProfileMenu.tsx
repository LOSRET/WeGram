import type { ReactNode } from 'react'

import type { PopupAnchor } from '../../lib/popupPlacement'
import { AnchoredPopup } from '../ContextMenu'

export interface ProfileMenuItem {
  key: string
  label: string
  icon: ReactNode
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}

interface ProfileMenuProps {
  anchor: PopupAnchor
  /** Non-empty groups; a rule separates each group from the next. */
  groups: ProfileMenuItem[][]
  onClose: () => void
}

/**
 * The 更多 card from the screenshot. It is portalled to the body and positioned by
 * the shared AnchoredPopup, so the sheet's own scroll clipping never cuts it off.
 */
export function ProfileMenu({ anchor, groups, onClose }: ProfileMenuProps) {
  return (
    <AnchoredPopup
      className="wx-profile-menu"
      anchor={anchor}
      placement={{ side: 'below', align: 'right', gap: 8 }}
      onClose={onClose}
    >
      {groups.map((group, groupIndex) => (
        <div className="wx-profile__menu-group" key={group[0]?.key ?? groupIndex}>
          {groupIndex > 0 ? <div className="wx-profile__menu-sep" role="separator" /> : null}
          {group.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              className={`wx-profile__menu-item${item.danger ? ' wx-profile__menu-item--danger' : ''}`}
              disabled={item.disabled}
              onClick={() => {
                onClose()
                item.onSelect()
              }}
            >
              <span className="wx-profile__menu-icon">{item.icon}</span>
              <span className="wx-profile__menu-label">{item.label}</span>
            </button>
          ))}
        </div>
      ))}
    </AnchoredPopup>
  )
}
