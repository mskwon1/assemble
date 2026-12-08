import { type SVGProps } from 'react'

export type IconName = 'arrow-left' | 'arrow-right' | 'calendar' | 'check' | 'chevron-down' | 'chevron-left' | 'chevron-right' | 'clock' | 'crown' | 'gamepad' | 'invite' | 'link' | 'people' | 'plus' | 'heart' | 'search' | 'steam' | 'settings' | 'log-out' | 'edit' | 'sun' | 'moon'

export function Icon({ name, size = 20, ...props }: { readonly name: IconName; readonly size?: number } & SVGProps<SVGSVGElement>) {
  const common = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, strokeWidth: 1.8 }
  return (
    <svg focusable="false" height={size} viewBox="0 0 24 24" width={size} {...props} aria-hidden="true">
      {name === 'gamepad' ? <><path {...common} d="M7.2 8.5h9.6c2.1 0 3.3 1.4 3.8 3.7l.5 2.7c.4 2-.8 3.6-2.4 3.6-1 0-1.8-.6-2.3-1.5l-.4-.8H8l-.4.8c-.5.9-1.3 1.5-2.3 1.5-1.6 0-2.8-1.6-2.4-3.6l.5-2.7c.5-2.3 1.7-3.7 3.8-3.7Z" /><path {...common} d="M7.1 12.1v3M5.6 13.6h3M16.7 13h.1M18.9 15.2h.1" /></> : null}
      {name === 'calendar' ? <><rect {...common} height="15" rx="2.5" width="16" x="4" y="5" /><path {...common} d="M8 3v4M16 3v4M4 10h16M8 14h3" /></> : null}
      {name === 'sun' ? <><circle {...common} cx="12" cy="12" r="4" /><path {...common} d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></> : null}
      {name === 'moon' ? <path {...common} d="M20 14.4A8.5 8.5 0 0 1 9.6 4 8.5 8.5 0 1 0 20 14.4Z" /> : null}
      {name === 'clock' ? <><circle {...common} cx="12" cy="12" r="8" /><path {...common} d="M12 7.8v4.6l3.1 1.9" /></> : null}
      {name === 'crown' ? <path {...common} d="m3 7 5 4 4-7 4 7 5-4-2 10H5L3 7Zm3 13h12" /> : null}
      {name === 'people' ? <><circle {...common} cx="9" cy="9" r="3" /><path {...common} d="M3.5 19c.6-3 2.5-4.6 5.5-4.6s4.9 1.6 5.5 4.6M16.3 7.2a2.7 2.7 0 0 1 0 5.2M17.2 14.7c1.8.7 2.9 2.1 3.3 4.3" /></> : null}
      {name === 'edit' ? <><path {...common} d="m14 5 5 5M4 20l4.5-1 12-12a2 2 0 0 0-3.5-3.5l-12 12L4 20Z" /></> : null}
      {name === 'settings' ? <><path {...common} d="m9.5 3-.6 2.3-1.6.9-2.2-.6-2 3.4 1.6 1.7v1.9L3.1 15l2 3.4 2.2-.6 1.6.9.6 2.3h4.1l.6-2.3 1.6-.9 2.2.6 2-3.4-1.6-1.7v-1.9L20 9l-2-3.4-2.2.6-1.6-.9-.6-2.3z" /><circle {...common} cx="11.6" cy="12" r="3" /></> : null}
      {name === 'log-out' ? <><path {...common} d="M10 4H5v16h5m-1-8h12m-4-4 4 4-4 4" /></> : null}
      {name === 'chevron-down' ? <path {...common} d="m5 8.5 7 7 7-7" /> : null}
      {name === 'chevron-left' ? <path {...common} d="m15.5 5-7 7 7 7" /> : null}
      {name === 'chevron-right' ? <path {...common} d="m8.5 5 7 7-7 7" /> : null}
      {name === 'heart' ? <path {...common} fill={props.fill ?? 'none'} d="M20.8 5.8a5.3 5.3 0 0 0-7.5 0L12 7.1l-1.3-1.3a5.3 5.3 0 0 0-7.5 7.5L12 22l8.8-8.7a5.3 5.3 0 0 0 0-7.5Z" /> : null}
      {name === 'search' ? <><circle {...common} cx="10.5" cy="10.5" r="6.5"/><path {...common} d="m16 16 5 5" /></> : null}
      {name === 'steam' ? <path fill="currentColor" d="M11.98 0C5.68 0 .51 4.86.02 11.04l6.43 2.66a3.4 3.4 0 0 1 1.91-.59l2.86-4.15v-.06a4.54 4.54 0 1 1 4.54 4.54h-.1l-4.08 2.92a3.43 3.43 0 0 1-6.8.61L.18 15.1A12 12 0 1 0 11.98 0Zm-4.5 17.8-1.47-.61a2.58 2.58 0 1 0 3.34-3.33c-.61-.25-1.27-.25-1.86-.05l1.52.63a1.82 1.82 0 1 1-1.53 3.36Zm11.3-8.9a3.03 3.03 0 1 0-6.06 0 3.03 3.03 0 0 0 6.06 0Zm-5.3 0a2.27 2.27 0 1 1 4.54 0 2.27 2.27 0 0 1-4.54 0Z" /> : null}
      {name === 'plus' ? <path {...common} d="M12 5v14M5 12h14" /> : null}
      {name === 'check' ? <path {...common} d="m4 12 5 5L20 6" /> : null}
      {name === 'link' ? <path {...common} d="m10 14 4-4m-6 3-1.5 1.5a3.5 3.5 0 0 0 5 5l3-3a3.5 3.5 0 0 0 0-5m1.5-.5 1.5-1.5a3.5 3.5 0 0 0-5-5l-3 3a3.5 3.5 0 0 0 0 5" /> : null}
      {name === 'invite' ? <><circle {...common} cx="9" cy="8" r="3.2" /><path {...common} d="M3 20v-1a6 6 0 0 1 12 0v1m3-13v6m-3-3h6" /></> : null}
      {name === 'arrow-left' ? <path {...common} d="M19 12H6m5-5-5 5 5 5" /> : null}
      {name === 'arrow-right' ? <path {...common} d="M5 12h13M14 7l5 5-5 5" /> : null}
    </svg>
  )
}
