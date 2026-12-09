import { describe, expect, it } from 'vitest'

import { mapSession, privacyPresetOf, privacyRulesFor, sessionKindOf } from './security'

describe('privacy presets', () => {
  it('recognises the three simple rule sets', () => {
    expect(privacyPresetOf([{ _: 'userPrivacySettingRuleAllowAll' }])).toBe('everyone')
    expect(privacyPresetOf([{ _: 'userPrivacySettingRuleAllowContacts' }])).toBe('contacts')
    expect(privacyPresetOf([{ _: 'userPrivacySettingRuleRestrictAll' }])).toBe('nobody')
  })

  it('reads an empty list as 没有人, which is what the server stores for restrictAll', () => {
    // TDLib: "If no rule matches, the action is not allowed" — the test DC
    // normalised userPrivacySettingRuleRestrictAll to [] (2026-12-09).
    expect(privacyPresetOf([])).toBe('nobody')
  })

  it('keeps an exception list as 自定义 instead of flattening it', () => {
    expect(
      privacyPresetOf([
        { _: 'userPrivacySettingRuleAllowAll' },
        { _: 'userPrivacySettingRuleRestrictUsers', user_ids: [21] },
      ]),
    ).toBe('custom')
    expect(privacyPresetOf(undefined)).toBe('custom')
    expect(privacyPresetOf({ _: 'userPrivacySettingRules', rules: [] })).toBe('custom')
  })

  it('writes back exactly one rule per preset', () => {
    expect(privacyRulesFor('everyone')).toEqual({
      _: 'userPrivacySettingRules',
      rules: [{ _: 'userPrivacySettingRuleAllowAll' }],
    })
    expect(privacyRulesFor('contacts')).toEqual({
      _: 'userPrivacySettingRules',
      rules: [{ _: 'userPrivacySettingRuleAllowContacts' }],
    })
    expect(privacyRulesFor('nobody')).toEqual({
      _: 'userPrivacySettingRules',
      rules: [{ _: 'userPrivacySettingRuleRestrictAll' }],
    })
  })
})

describe('session mapping', () => {
  it('folds TDLib device types into the five list shapes', () => {
    expect(sessionKindOf({ _: 'sessionDeviceTypeIphone' })).toBe('phone')
    expect(sessionKindOf({ _: 'sessionDeviceTypeIpad' })).toBe('tablet')
    expect(sessionKindOf({ _: 'sessionDeviceTypeWindows' })).toBe('desktop')
    expect(sessionKindOf({ _: 'sessionDeviceTypeChrome' })).toBe('web')
    expect(sessionKindOf({ _: 'sessionDeviceTypeUnknown' })).toBe('other')
  })

  it('maps a session row and falls back to the application name', () => {
    const row = mapSession({
      id: '1234567890',
      is_current: false,
      is_unconfirmed: true,
      device_type: { _: 'sessionDeviceTypeIphone' },
      application_name: 'Telegram iOS',
      application_version: '11.11',
      device_model: '',
      platform: 'iOS',
      system_version: '18.2',
      location: 'Shanghai, China',
      ip_address: '203.0.113.7',
      last_active_date: 1_700_000_000,
      log_in_date: 1_690_000_000,
    })
    expect(row).toEqual({
      id: '1234567890',
      current: false,
      unconfirmed: true,
      name: 'Telegram iOS 11.11',
      application: 'Telegram iOS 11.11',
      platform: 'iOS 18.2',
      kind: 'phone',
      location: 'Shanghai, China',
      ip: '203.0.113.7',
      lastActiveAt: 1_700_000_000,
      loggedInAt: 1_690_000_000,
    })
  })

  it('keeps a nameless session from drawing an empty row', () => {
    expect(mapSession({ id: 5 }).name).toBe('未知设备')
    expect(mapSession({ id: 5 }).id).toBe('5')
  })
})
