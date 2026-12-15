import type { ReactNode, SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

/**
 * The line-icon family of the Telegram-style profile sheet. Every glyph shares
 * one 24 px grid, round joins and the same optical weight; the two action glyphs
 * that read better filled (消息, 更多) are filled in the same grid.
 */
function LineIcon({
  size = 20,
  children,
  weight = 1.75,
  ...rest
}: IconProps & { children: ReactNode; weight?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

export function MessageIcon({ size = 22, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d="M12 3.2c-4.9 0-8.9 3.5-8.9 7.9 0 2.35 1.17 4.46 3.02 5.87-.2 1.25-.75 2.36-1.63 3.3-.2.2-.08.55.2.58 1.86.16 3.48-.42 4.8-1.45.82.18 1.67.27 2.51.27 4.9 0 8.9-3.52 8.9-7.93S16.9 3.2 12 3.2Z" />
    </svg>
  )
}

export function BellIcon({ size = 22, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <path d="M6.2 10a5.8 5.8 0 0 1 11.6 0c0 2.03.66 3.66 1.77 4.92.38.44.06 1.13-.53 1.13H4.96c-.6 0-.91-.69-.53-1.13C5.54 13.66 6.2 12.03 6.2 10Z" />
      <path d="M9.8 19.1a2.35 2.35 0 0 0 4.4 0" />
    </LineIcon>
  )
}

export function BellOffIcon({ size = 22, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <path d="M8.5 5.25A5.8 5.8 0 0 1 17.8 10c0 1.35.29 2.54.8 3.6M5.45 9.2c.1-.92.4-1.76.82-2.5M6.28 13.88c.25.4.48.78.66 1.17.38.79.57 1.2.78 1.32.26.15.6.13 1.02.13h6.55" />
      <path d="M9.8 19.1a2.35 2.35 0 0 0 4.4 0M4.2 4.2l15.6 15.6" />
    </LineIcon>
  )
}

export function PhoneIcon({ size = 22, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <path d="M7.15 3.85 4.9 5.05c-.86.46-1.28 1.47-.95 2.39 1.54 6.78 5.09 10.33 11.87 11.87.92.21 1.87-.22 2.26-1.08l1.02-2.23a1.4 1.4 0 0 0-.64-1.85l-2.78-1.43a1.52 1.52 0 0 0-1.73.23l-1.03.97c-1.63-.88-2.87-2.08-3.82-3.79l.98-1.1c.43-.48.52-1.18.22-1.77L8.6 4.3a1.13 1.13 0 0 0-1.45-.45Z" />
    </LineIcon>
  )
}

export function MoreDotsIcon({ size = 22, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <circle cx="5.4" cy="12" r="1.85" />
      <circle cx="12" cy="12" r="1.85" />
      <circle cx="18.6" cy="12" r="1.85" />
    </svg>
  )
}

export function CloseIcon({ size = 20, ...rest }: IconProps) {
  return (
    <LineIcon size={size} weight={1.65} {...rest}>
      <path d="M5.2 5.2 18.8 18.8M18.8 5.2 5.2 18.8" />
    </LineIcon>
  )
}

export function AtIcon({ size = 20, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <circle cx="12" cy="12" r="3.6" />
      <path d="M15.6 12v1.15a2.1 2.1 0 0 0 4.2 0V12a7.8 7.8 0 1 0-3.05 6.2" />
    </LineIcon>
  )
}

export function UsersIcon({ size = 20, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <circle cx="9" cy="8.4" r="3.05" />
      <path d="M3.4 19.1c.35-3.1 2.5-5.05 5.6-5.05s5.25 1.95 5.6 5.05M15.35 5.75a3 3 0 0 1 0 5.35M17.1 14.35c2.02.5 3.3 2.08 3.55 4.75" />
    </LineIcon>
  )
}

export function InfoIcon({ size = 20, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 10.7v5.1" />
      <circle cx="12" cy="7.75" r="0.95" fill="currentColor" stroke="none" />
    </LineIcon>
  )
}

export function EditIcon({ size = 20, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <path d="M4.2 19.8 5.4 15 15.95 4.45a2.05 2.05 0 0 1 2.9 0l.7.7a2.05 2.05 0 0 1 0 2.9L9 18.6l-4.8 1.2Z" />
      <path d="m14.4 6 3.6 3.6" />
    </LineIcon>
  )
}

export function AddContactIcon({ size = 20, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <circle cx="9.4" cy="8.15" r="3.15" />
      <path d="M3.6 19.15c.4-3.3 2.6-5.35 5.8-5.35 1.35 0 2.55.35 3.57 1M18 8.2v6M15 11.2h6" />
    </LineIcon>
  )
}

export function BlockUserIcon({ size = 20, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <path d="M8.15 12.05V6.6a1.3 1.3 0 0 1 2.6 0V11M10.75 10.55V4.9a1.3 1.3 0 0 1 2.6 0v5.65M13.35 10.55V5.9a1.3 1.3 0 0 1 2.6 0v5.25M15.95 11.15V9.2a1.3 1.3 0 0 1 2.6 0v6c0 3.25-2.35 5.6-5.6 5.6h-1.1a5.5 5.5 0 0 1-4.35-2.18l-2.7-3.47a1.42 1.42 0 0 1 2.2-1.78l1.15 1.5" />
    </LineIcon>
  )
}

export function TrashIcon({ size = 20, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <path d="M4.5 6.6h15M9.1 6.6V4.9c0-.6.5-1.1 1.1-1.1h3.6c.6 0 1.1.5 1.1 1.1v1.7M6.45 6.6l.8 12.1c.06.9.8 1.6 1.7 1.6h6.1c.9 0 1.64-.7 1.7-1.6l.8-12.1M10 10.55v5.6M14 10.55v5.6" />
    </LineIcon>
  )
}

export function CopyIcon({ size = 20, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <rect x="8.4" y="8.4" width="11.2" height="11.2" rx="2" />
      <path d="M15.6 8.4V6.3a1.9 1.9 0 0 0-1.9-1.9H6.3a1.9 1.9 0 0 0-1.9 1.9v7.4a1.9 1.9 0 0 0 1.9 1.9h2.1" />
    </LineIcon>
  )
}

export function ReportIcon({ size = 20, ...rest }: IconProps) {
  return (
    <LineIcon size={size} {...rest}>
      <path d="M6.2 20V4.2M6.2 4.8c3.8-2.15 7.6 2.15 11.4 0v8.15c-3.8 2.15-7.6-2.15-11.4 0" />
    </LineIcon>
  )
}
