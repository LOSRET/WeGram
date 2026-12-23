import type { Logger } from './util'

/**
 * Watches the operating system proxy settings while the app runs (design doc §6.4).
 *
 * Chromium/Electron expose no "the system proxy changed" event and Node has no
 * dependency-free registry watch API. The key WinINET writes is small, so one
 * silent `reg query` (injected as `read`) every `WATCH_MS` compared against the
 * previous answer is the change signal. Nothing here decides which proxy is in
 * force: a change only asks `ProxyController.refresh()` to re-read, probe and
 * apply, which then publishes `evt:proxy` if the result differs.
 *
 * The poll runs only while `enabled()` says the OS proxy is an actual input
 * (`system` mode without the development override), and a failed read is never
 * mistaken for a change.
 */
const WATCH_MS = 2_000

export interface SystemProxyWatchOptions {
  /** Raw settings text, or `null` when the reader did not answer. */
  read: () => Promise<string | null>
  /** False while the mode does not follow the OS proxy. */
  enabled: () => boolean
  onChange: () => void
  logger: Logger
  pollMs?: number
}

/**
 * Turns a sequence of readings into change notifications. The first successful
 * reading is the baseline; `null` readings are ignored so a transient `reg`
 * failure does not fire (or reset the baseline). Pure so the rule is testable.
 */
export function createProxyChangeDetector(onChange: () => void): (reading: string | null) => void {
  let baseline: string | undefined
  return (reading: string | null): void => {
    if (reading === null) return
    if (baseline === undefined) {
      baseline = reading
      return
    }
    if (reading !== baseline) {
      baseline = reading
      onChange()
    }
  }
}

/** Starts the watcher; the returned disposer stops it and drops any pending tick. */
export function watchSystemProxy(options: SystemProxyWatchOptions): () => void {
  const pollMs = options.pollMs ?? WATCH_MS
  const observe = createProxyChangeDetector(options.onChange)
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null

  const tick = async (): Promise<void> => {
    if (stopped) return
    if (options.enabled()) {
      let reading: string | null = null
      try {
        reading = await options.read()
      } catch (error) {
        options.logger.warn(
          'system proxy watch read failed:',
          error instanceof Error ? error.message : error,
        )
      }
      if (stopped) return
      observe(reading)
    }
    timer = setTimeout(() => {
      void tick()
    }, pollMs)
  }

  timer = setTimeout(() => {
    void tick()
  }, pollMs)

  return (): void => {
    stopped = true
    if (timer) clearTimeout(timer)
    timer = null
  }
}
