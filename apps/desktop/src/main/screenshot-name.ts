/**
 * 截图's file name (design doc §9.11.3): `WeGram-YYYYMMDD-HHmmss.png`.
 *
 * Local time, no colons (Windows refuses them), and sortable — a folder of captures
 * reads in the order they were taken. Pure so `pnpm test` can pin the shape without
 * Electron.
 */
export function screenshotFileName(date: Date): string {
  const pad = (value: number, width = 2): string => String(value).padStart(width, '0')
  const stamp =
    String(date.getFullYear()) +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    '-' +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  return `WeGram-${stamp}.png`
}
