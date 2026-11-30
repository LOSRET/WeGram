import type {
  AccountScopedEventChannel,
  EventChannel,
  EventPayload,
  GlobalEventChannel,
} from '@wegram/protocol'

export interface EventSink {
  send(
    channel: EventChannel,
    envelope: { seq: number; accountId?: number; payload: unknown },
  ): void
}

/**
 * Batches adapter events before they cross IPC.
 *
 * A busy group can produce thousands of TDLib updates per second; sending one IPC
 * message per update would stall the renderer (design doc §6.1). The 60ms
 * window keeps the list responsive without humanly noticeable lag.
 *
 * One counter serves every account (`seq`), because a hole must stay detectable
 * no matter which account produced the events around it; the account an event
 * belongs to travels beside it (design doc §7.2, 多账号).
 */
export class EventBus {
  private seq = 0
  private readonly pending: Array<{
    channel: EventChannel
    payload: unknown
    accountId?: number
  }> = []
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly sink: EventSink,
    private readonly flushMs = 60,
  ) {}

  /** An event that belongs to one account; `accountId` is required for those channels. */
  publish<C extends AccountScopedEventChannel>(
    channel: C,
    payload: EventPayload<C>,
    accountId: number,
  ): void
  /** An app-wide event (theme, proxy, the account list) for every window. */
  publish<C extends GlobalEventChannel>(channel: C, payload: EventPayload<C>): void
  publish(channel: EventChannel, payload: unknown, accountId?: number): void {
    this.pending.push({
      channel,
      payload,
      ...(accountId === undefined ? {} : { accountId }),
    })
    if (this.timer) return
    this.timer = setTimeout(() => this.flush(), this.flushMs)
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (!this.pending.length) return
    const batch = this.pending.splice(0, this.pending.length)
    for (const item of batch) {
      this.seq += 1
      this.sink.send(
        item.channel,
        item.accountId === undefined
          ? { seq: this.seq, payload: item.payload }
          : { seq: this.seq, accountId: item.accountId, payload: item.payload },
      )
    }
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.pending.length = 0
  }
}
