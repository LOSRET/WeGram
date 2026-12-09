import { describe, expect, it } from 'vitest'

import { autoDownloadSettingsFor } from './download'

const PRESETS = {
  low: {
    _: 'autoDownloadSettings',
    is_auto_download_enabled: true,
    max_photo_file_size: 100,
    max_video_file_size: 200,
    max_other_file_size: 300,
  },
  medium: {
    _: 'autoDownloadSettings',
    is_auto_download_enabled: true,
    max_photo_file_size: 1000,
    max_video_file_size: 2000,
    max_other_file_size: 3000,
  },
  high: {
    _: 'autoDownloadSettings',
    is_auto_download_enabled: true,
    max_photo_file_size: 10_000,
    max_video_file_size: 20_000,
    max_other_file_size: 30_000,
  },
}

describe('autoDownloadSettingsFor', () => {
  it('writes the chosen template with auto-download enabled', () => {
    expect(autoDownloadSettingsFor(PRESETS, 'high', 'high')).toMatchObject({
      _: 'autoDownloadSettings',
      is_auto_download_enabled: true,
      max_photo_file_size: 10_000,
    })
  })

  it('uses the network fallback for off and keeps its size caps', () => {
    expect(autoDownloadSettingsFor(PRESETS, 'off', 'low')).toMatchObject({
      is_auto_download_enabled: false,
      max_photo_file_size: 100,
      max_video_file_size: 200,
      max_other_file_size: 300,
    })
  })

  it('survives a presets answer that lacks a template', () => {
    expect(autoDownloadSettingsFor(undefined, 'medium', 'medium')).toEqual({
      _: 'autoDownloadSettings',
      is_auto_download_enabled: true,
    })
  })
})
