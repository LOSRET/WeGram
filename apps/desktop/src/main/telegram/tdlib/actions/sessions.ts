import type { SessionsState } from '@wegram/protocol'

import type { TdObject } from '../client'
import { asArray } from '../json'
import { mapSession } from '../map/security'
import type { ActionDeps } from './deps'

/**
 * 登录设备 (design doc §9.11.3): TDLib's `getActiveSessions`.
 *
 * The answer is TDLib's own order — the current session first — and every row is
 * narrowed to the fields the list draws. A row without an id cannot be terminated
 * and is dropped rather than drawn as a dead button.
 */
export async function activeSessions(deps: ActionDeps): Promise<SessionsState> {
  const raw = (await deps.invoke({ _: 'getActiveSessions' })) as TdObject | undefined
  const sessions = asArray<TdObject>(raw?.sessions)
    .map(mapSession)
    .filter((session) => session.id.length > 0)
  const days = Number(raw?.inactive_session_ttl_days)
  return {
    sessions,
    inactiveTtlDays: Number.isFinite(days) && days > 0 ? Math.floor(days) : 0,
  }
}

/** 下线: `terminateSession` with the opaque id the list was handed. */
export async function terminateSession(deps: ActionDeps, sessionId: string): Promise<void> {
  await deps.invoke({ _: 'terminateSession', session_id: sessionId })
}

/** 退出所有其他设备: TDLib keeps the current session by definition. */
export async function terminateOtherSessions(deps: ActionDeps): Promise<void> {
  await deps.invoke({ _: 'terminateAllOtherSessions' })
}
