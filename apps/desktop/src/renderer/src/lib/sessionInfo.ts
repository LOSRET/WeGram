import type { SessionDevice } from '@wegram/protocol'

import { calendarDaysAgo, formatClock } from './format'

/**
 * 最后活跃 in the list's own words: minutes for the last hour, a clock for today
 * and yesterday, a weekday within the week, then the date. 0 is TDLib's "never
 * active" and must not read as 1970.
 */
export function sessionLastActive(seconds: number, now: Date = new Date()): string {
  if (!seconds) return '从未活跃'
  const date = new Date(seconds * 1000)
  const elapsed = now.getTime() - date.getTime()
  if (elapsed >= 0 && elapsed < 60_000) return '刚刚在线'
  if (elapsed >= 0 && elapsed < 3_600_000) {
    return `${Math.max(1, Math.floor(elapsed / 60_000))} 分钟前在线`
  }

  const days = calendarDaysAgo(seconds, now)
  if (days <= 0) return `今天 ${formatClock(date)} 在线`
  if (days === 1) return `昨天 ${formatClock(date)} 在线`
  if (days < 7) {
    const weekdays = ['日', '一', '二', '三', '四', '五', '六']
    return `星期${weekdays[date.getDay()]} ${formatClock(date)} 在线`
  }
  const stamp = `${date.getMonth() + 1}月${date.getDate()}日`
  return date.getFullYear() === now.getFullYear()
    ? `${stamp}在线`
    : `${date.getFullYear()}年${stamp}在线`
}

/**
 * The grey line under a session's name: where it runs, where it connected from
 * and when it was last used. The application is left out on purpose — the device
 * name already identifies the session and a second version string only wraps the
 * line on the settings window's 360 px column.
 */
export function sessionMeta(session: SessionDevice, now: Date = new Date()): string {
  const parts: string[] = []
  if (session.platform) parts.push(session.platform)
  // TDLib's location is "City, Country"; the city is what tells two devices apart.
  const city = session.location.split(',')[0]?.trim()
  if (city) parts.push(city)
  // The session reading this is online by definition: its last_active_date is
  // "the last request", which a fixture would leave stale.
  parts.push(session.current ? '当前在线' : sessionLastActive(session.lastActiveAt, now))
  if (session.unconfirmed) parts.push('等待确认')
  return parts.join(' · ')
}
