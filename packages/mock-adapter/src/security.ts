import type {
  BlockedList,
  BlockedSenderKind,
  PrivacyItem,
  PrivacyPreset,
  PrivacyPresetWrite,
  PrivacyState,
  SessionsState,
} from '@wegram/protocol'
import { blockedSeed } from '@wegram/mock-fixtures'
import { createFakeSecurity } from '@wegram/mock-session'

/**
 * The fixture account's 隐私与安全 + 登录设备 state.
 *
 * The rules and the session rows come from `@wegram/mock-session` (the browser
 * preview serves the same ones); this file only adapts them to the seam and adds
 * the blocked senders the demo dataset names.
 */
export function createMockSecurity() {
  const state = createFakeSecurity({
    blocked: blockedSeed,
    now: Math.floor(Date.now() / 1000),
  })

  return {
    activeSessions: async (): Promise<SessionsState> => state.sessions(),

    terminateSession: async (sessionId: string): Promise<void> => {
      state.terminate(sessionId)
    },

    terminateOtherSessions: async (): Promise<void> => {
      state.terminateOthers()
    },

    privacyState: async (): Promise<PrivacyState> => state.privacy(),

    setPrivacy: async (item: PrivacyItem, preset: PrivacyPresetWrite): Promise<PrivacyPreset> =>
      state.setPrivacy(item, preset),

    blockedSenders: async (input: { offset?: number; limit?: number }): Promise<BlockedList> => {
      const all = state.blocked()
      const offset = Math.max(0, input.offset ?? 0)
      return {
        senders: all.slice(offset, offset + (input.limit ?? 50)),
        total: all.length,
      }
    },

    unblockSender: async (sender: { kind: BlockedSenderKind; id: number }): Promise<void> => {
      state.unblock(sender.kind, sender.id)
    },
  }
}
