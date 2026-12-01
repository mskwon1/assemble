import { type SVGProps } from 'react'

export type IconName = 'arrow-right' | 'calendar' | 'chevron-down' | 'chevron-left' | 'chevron-right' | 'clock' | 'gamepad' | 'people' | 'plus'

export function Icon({ name, size = 20, ...props }: { readonly name: IconName; readonly size?: number } & SVGProps<SVGSVGElement>) {
  const common = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, strokeWidth: 1.8 }
  return (
    <svg focusable="false" height={size} viewBox="0 0 24 24" width={size} {...props} aria-hidden="true">
      {name === 'gamepad' ? <><path {...common} d="M7.2 8.5h9.6c2.1 0 3.3 1.4 3.8 3.7l.5 2.7c.4 2-.8 3.6-2.4 3.6-1 0-1.8-.6-2.3-1.5l-.4-.8H8l-.4.8c-.5.9-1.3 1.5-2.3 1.5-1.6 0-2.8-1.6-2.4-3.6l.5-2.7c.5-2.3 1.7-3.7 3.8-3.7Z" /><path {...common} d="M7.1 12.1v3M5.6 13.6h3M16.7 13h.1M18.9 15.2h.1" /></> : null}
      {name === 'calendar' ? <><rect {...common} height="15" rx="2.5" width="16" x="4" y="5" /><path {...common} d="M8 3v4M16 3v4M4 10h16M8 14h3" /></> : null}
      {name === 'clock' ? <><circle {...common} cx="12" cy="12" r="8" /><path {...common} d="M12 7.8v4.6l3.1 1.9" /></> : null}
      {name === 'people' ? <><circle {...common} cx="9" cy="9" r="3" /><path {...common} d="M3.5 19c.6-3 2.5-4.6 5.5-4.6s4.9 1.6 5.5 4.6M16.3 7.2a2.7 2.7 0 0 1 0 5.2M17.2 14.7c1.8.7 2.9 2.1 3.3 4.3" /></> : null}
      {name === 'chevron-down' ? <path {...common} d="m5 8.5 7 7 7-7" /> : null}
      {name === 'chevron-left' ? <path {...common} d="m15.5 5-7 7 7 7" /> : null}
      {name === 'chevron-right' ? <path {...common} d="m8.5 5 7 7-7 7" /> : null}
      {name === 'plus' ? <path {...common} d="M12 5v14M5 12h14" /> : null}
      {name === 'arrow-right' ? <path {...common} d="M5 12h13M14 7l5 5-5 5" /> : null}
    </svg>
  )
}
