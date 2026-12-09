/**
 * 黑名单's demo rows: senders the fixture account has blocked.
 *
 * The ids name real fixture people and a channel, so the list's titles, handles
 * and faces match what the rest of the demo shows. Both fakes pass this seed to
 * `createFakeSecurity`; nothing here is state — unblocking only mutates the fake
 * session's copy.
 */

export interface BlockedSeed {
  kind: 'user' | 'chat'
  id: number
  title: string
  username?: string
  subtitle?: string
}

export const blockedSeed: readonly BlockedSeed[] = [
  {
    kind: 'user',
    id: 22,
    title: 'Ben Carter',
    username: 'ben_carter',
    subtitle: '@ben_carter',
  },
  {
    kind: 'user',
    id: 25,
    title: 'Eva Müller',
    username: 'eva_m',
    subtitle: '@eva_m',
  },
  {
    kind: 'chat',
    id: 5,
    title: 'Telegram News',
    subtitle: '频道',
  },
]
