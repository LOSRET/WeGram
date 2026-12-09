import type { PrivacyPreset, SessionDevice, SessionKind } from '@wegram/protocol'

import type { TdObject } from '../client'

/**
 * 隐私与安全's rule sets, narrowed to what the panel draws.
 *
 * TDLib's rule list is ordered and supports named exceptions. The panel offers the
 * official client's simple presets, so exactly one of the three single-rule shapes
 * is a preset; every richer set — allow everybody except these users, contacts
 * except some groups — is 自定义 and is left untouched until the reader picks a
 * preset.
 */
export function privacyPresetOf(rules: unknown): PrivacyPreset {
  if (!Array.isArray(rules)) return 'custom'
  /**
   * TDLib documents an empty list as "if no rule matches, the action is not
   * allowed" — i.e. nobody, which is also what the server normalises
   * `restrictAll` to (measured on the test DC 2026-12-09). Reading it as 自定义
   * made the panel show 自定义 right after the reader picked 没有人.
   */
  if (rules.length === 0) return 'nobody'
  if (rules.length !== 1) return 'custom'
  const name = (rules[0] as TdObject | undefined)?._
  switch (name) {
    case 'userPrivacySettingRuleAllowAll':
      return 'everyone'
    case 'userPrivacySettingRuleAllowContacts':
      return 'contacts'
    case 'userPrivacySettingRuleRestrictAll':
      return 'nobody'
    default:
      return 'custom'
  }
}

/** The single-rule list a preset writes back. `custom` is never written. */
export function privacyRulesFor(preset: 'everyone' | 'contacts' | 'nobody'): TdObject {
  const name =
    preset === 'everyone'
      ? 'userPrivacySettingRuleAllowAll'
      : preset === 'contacts'
        ? 'userPrivacySettingRuleAllowContacts'
        : 'userPrivacySettingRuleRestrictAll'
  return { _: 'userPrivacySettingRules', rules: [{ _: name }] }
}

/**
 * Which icon the 登录设备 row draws: TDLib's `SessionDeviceType` folded into the
 * five shapes the list has. An unknown type is `other` — never a guess that
 * would label a phone as a desktop.
 */
export function sessionKindOf(deviceType: unknown): SessionKind {
  const name = typeof deviceType === 'string' ? deviceType : (deviceType as TdObject | undefined)?._
  switch (name) {
    case 'sessionDeviceTypeAndroid':
    case 'sessionDeviceTypeIphone':
    case 'sessionDeviceTypeApple':
      return 'phone'
    case 'sessionDeviceTypeIpad':
      return 'tablet'
    case 'sessionDeviceTypeWindows':
    case 'sessionDeviceTypeMac':
    case 'sessionDeviceTypeLinux':
    case 'sessionDeviceTypeUbuntu':
    case 'sessionDeviceTypeXbox':
      return 'desktop'
    case 'sessionDeviceTypeChrome':
    case 'sessionDeviceTypeEdge':
    case 'sessionDeviceTypeFirefox':
    case 'sessionDeviceTypeOpera':
    case 'sessionDeviceTypeSafari':
    case 'sessionDeviceTypeBrave':
    case 'sessionDeviceTypeVivaldi':
      return 'web'
    default:
      return 'other'
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function seconds(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0
}

/**
 * One TDLib `session` as the list draws it. The id stays the string TDLib sent —
 * `terminateSession` takes it back verbatim — and a missing device model falls back
 * to the application name, so a row never has an empty title.
 */
export function mapSession(raw: TdObject): SessionDevice {
  const application = [text(raw.application_name), text(raw.application_version)]
    .filter(Boolean)
    .join(' ')
  const platform = [text(raw.platform), text(raw.system_version)].filter(Boolean).join(' ')
  return {
    id: String(raw.id ?? ''),
    current: raw.is_current === true,
    unconfirmed: raw.is_unconfirmed === true,
    name: text(raw.device_model) || application || '未知设备',
    application,
    platform,
    kind: sessionKindOf(raw.device_type),
    location: text(raw.location),
    ip: text(raw.ip_address),
    lastActiveAt: seconds(raw.last_active_date),
    loggedInAt: seconds(raw.log_in_date),
  }
}
