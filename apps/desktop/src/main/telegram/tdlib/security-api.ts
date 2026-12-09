import type {
  BlockedList,
  BlockedSenderKind,
  PasswordState,
  PrivacyItem,
  PrivacyPreset,
  PrivacyPresetWrite,
  PrivacyState,
  SessionsState,
} from '@wegram/protocol'

import * as actions from './actions'
import type { ActionDeps } from './actions'

/**
 * 隐私与安全 and 登录设备 as one bound object, the way `user-api.ts` binds the
 * person card. The deps are read on the call: this object is built before the
 * adapter's constructor has finished creating `actionDeps`.
 */
export function createSecurityApi(getDeps: () => ActionDeps) {
  return {
    /** 登录设备: every signed-in session, current one first. */
    activeSessions: async (): Promise<SessionsState> => actions.activeSessions(getDeps()),

    /** 下线 one device. */
    terminateSession: async (sessionId: string): Promise<void> =>
      actions.terminateSession(getDeps(), sessionId),

    /** 退出所有其他设备. */
    terminateOtherSessions: async (): Promise<void> => actions.terminateOtherSessions(getDeps()),

    /** The six privacy rows, read together. */
    privacyState: async (): Promise<PrivacyState> => actions.privacyState(getDeps()),

    /** One row's write, answered with what TDLib stored. */
    setPrivacy: async (item: PrivacyItem, preset: PrivacyPresetWrite): Promise<PrivacyPreset> =>
      actions.setPrivacy(getDeps(), item, preset),

    /** 黑名单: one page of blocked senders. */
    blockedSenders: async (input: { offset?: number; limit?: number }): Promise<BlockedList> =>
      actions.blockedSenders(getDeps(), input),

    /** 移出黑名单. */
    unblockSender: async (sender: { kind: BlockedSenderKind; id: number }): Promise<void> =>
      actions.unblockSender(getDeps(), sender),

    /** 两步验证: the account's password state (never the password). */
    passwordState: async (): Promise<PasswordState> => actions.passwordState(getDeps()),

    /** 设置 / 修改 / 关闭 两步验证, answered with TDLib's new state. */
    setPassword: async (input: {
      currentPassword?: string
      newPassword: string
      hint?: string
    }): Promise<PasswordState> => actions.setPassword(getDeps(), input),
  }
}
