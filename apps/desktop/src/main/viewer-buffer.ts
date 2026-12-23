import type { ViewerBufferedSpan } from '@wegram/protocol'

/**
 * Remembers the viewer's loaded timeline runs across window reloads.
 *
 * The `<video>` element is rebuilt whenever the viewer window is reopened, so
 * its own `buffered` list starts empty even when TDLib still has those bytes on
 * disk. This small process-lifetime cache lets the reopened player paint the
 * previously loaded runs immediately; it is deliberately not persisted, and
 * clearing the media cache or switching accounts drops it.
 */
export class ViewerBufferedCache {
  private readonly byFile = new Map<number, ViewerBufferedSpan[]>()

  constructor(private readonly limit = 256) {}

  get(fileId: number): ViewerBufferedSpan[] {
    const spans = this.byFile.get(fileId)
    if (!spans) return []
    this.byFile.delete(fileId)
    this.byFile.set(fileId, spans)
    return spans.map((span) => ({ ...span }))
  }

  set(fileId: number, spans: readonly ViewerBufferedSpan[]): void {
    this.byFile.delete(fileId)
    if (spans.length === 0) return
    this.byFile.set(
      fileId,
      spans.map((span) => ({ ...span })),
    )
    while (this.byFile.size > this.limit) {
      const oldest = this.byFile.keys().next().value
      if (oldest === undefined) break
      this.byFile.delete(oldest)
    }
  }

  clear(): void {
    this.byFile.clear()
  }
}

export const viewerBufferedCache = new ViewerBufferedCache()
