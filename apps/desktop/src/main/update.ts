import { net, shell } from 'electron'

import { AppError } from '@wegram/protocol'
import type { UpdateCheck } from '@wegram/protocol'

/**
 * 关于 → 检查更新 (design doc §9.11.3).
 *
 * The release workflow publishes one GitHub release per version, so the check is a
 * single read of `/releases/latest`: no metadata server, no updater, no download.
 * A newer tag means 「有新版本」 and the release page opens in the browser; installing
 * stays the installer's job.
 */

export const LATEST_RELEASE_URL = 'https://api.github.com/repos/LOSRET/WeGram/releases/latest'
/** 打开发布页: the human-readable release list (the API URL is not a page). */
export const RELEASES_PAGE_URL = 'https://github.com/LOSRET/WeGram/releases/latest'

export async function openReleasePage(): Promise<void> {
  await shell.openExternal(RELEASES_PAGE_URL)
}

/** `1.2.3` / `v1.2.3-beta.1` → its comparable parts; null for anything else. */
export function versionParts(version: string): { core: number[]; prerelease: string } | null {
  const match = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/.exec(version.trim())
  if (!match) return null
  return {
    core: [Number(match[1] ?? 0), Number(match[2] ?? 0), Number(match[3] ?? 0)],
    prerelease: match[4] ?? '',
  }
}

/**
 * Semver ordering, enough for our own tags: numeric cores first, then a build with
 * no prerelease outranks one with (1.0.0 > 1.0.0-rc.1), and two prereleases compare
 * lexically. An unparseable version never claims an update.
 */
export function isNewerVersion(current: string, latest: string): boolean {
  const left = versionParts(current)
  const right = versionParts(latest)
  if (!left || !right) return false
  for (let index = 0; index < 3; index += 1) {
    const a = left.core[index] ?? 0
    const b = right.core[index] ?? 0
    if (a !== b) return b > a
  }
  if (left.prerelease === right.prerelease) return false
  if (left.prerelease === '') return false
  if (right.prerelease === '') return true
  return right.prerelease > left.prerelease
}

export async function checkForUpdate(currentVersion: string): Promise<UpdateCheck> {
  const checkedAt = Math.floor(Date.now() / 1000)
  let response: Awaited<ReturnType<typeof net.fetch>>
  try {
    response = await net.fetch(LATEST_RELEASE_URL, {
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': 'WeGram-Desktop',
      },
      signal: AbortSignal.timeout(12_000),
    })
  } catch (error) {
    throw new AppError(
      'network',
      `无法连接更新服务器：${error instanceof Error ? error.message : String(error)}`,
    )
  }
  // A repository with no release yet is a legitimate "nothing newer".
  if (response.status === 404) {
    return present(currentVersion, null, null, null, checkedAt)
  }
  if (response.status === 403 || response.status === 429) {
    // GitHub's unauthenticated API allows 60 requests an hour per address.
    throw new AppError('rate_limited', '检查更新太频繁，请稍后再试')
  }
  if (!response.ok) {
    throw new AppError('network', `检查更新失败（HTTP ${response.status}）`)
  }
  const body: unknown = await response.json()
  const record = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const tag = typeof record['tag_name'] === 'string' ? record['tag_name'] : ''
  const url = typeof record['html_url'] === 'string' ? record['html_url'] : null
  const notes = typeof record['body'] === 'string' ? record['body'].trim() : ''
  return present(currentVersion, tag || null, url, notes || null, checkedAt)
}

function present(
  currentVersion: string,
  tag: string | null,
  url: string | null,
  notes: string | null,
  checkedAt: number,
): UpdateCheck {
  const latestVersion = tag ? tag.replace(/^v/, '') : null
  return {
    currentVersion,
    latestVersion,
    available: latestVersion !== null && isNewerVersion(currentVersion, latestVersion),
    url,
    notes,
    checkedAt,
  }
}
