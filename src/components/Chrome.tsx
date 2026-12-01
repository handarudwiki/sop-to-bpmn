export const embedded = window.self !== window.top

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" className="fill-ink" />
      <path d="M11 8.5V23.5M11 9.5H19.5M11 16.2H16.5" fill="none" className="stroke-accent-ink" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="22.4" cy="9.5" r="2.5" className="fill-glow-indigo" />
      <circle cx="19.3" cy="16.2" r="2.1" className="fill-accent-ink" opacity="0.7" />
    </svg>
  )
}
