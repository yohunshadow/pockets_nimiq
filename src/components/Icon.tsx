import type { IconKey } from '../lib/store'

type Name = IconKey | 'plus' | 'arrow-in' | 'send' | 'back' | 'close' | 'wallet' | 'check' | 'alert' | 'clock' | 'edit' | 'archive' | 'move' | 'copy' | 'external' | 'chevron' | 'refresh' | 'info' | 'split' | 'restore'

const P: Record<Name, string> = {
  food: 'M7 3v8a2 2 0 0 0 2 2v8M11 3v6M3 3v6a4 4 0 0 0 4 4M17 21V3c-2.2 0-4 2.7-4 6v4h4',
  home: 'M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10',
  savings: 'M5 11c0-3.3 3.1-6 7-6s7 2.7 7 6c0 2-1.1 3.7-2.8 4.8L16 19h-3l-.4-1.5a9 9 0 0 1-1.2 0L11 19H8l-.4-3.4A5.7 5.7 0 0 1 5 11zM19 10h2M10 8h4',
  fun: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.6 6.7 19.4l1.2-6L3.4 9.3l6-.7z',
  bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  travel: 'M2 16l20-8-4 10-6-3-3 4v-5l9-6-11 5z',
  health: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  gift: 'M4 10h16v4H4zM5 14h14v7H5zM12 10v11M12 10c-2-4-6-4-6-1.5S12 10 12 10zm0 0c2-4 6-4 6-1.5S12 10 12 10z',
  study: 'M3 8l9-4 9 4-9 4zM7 10v5c3 2 7 2 10 0v-5',
  ride: 'M5 16V9l2-4h10l2 4v7M5 16h14M5 16v3M19 16v3M5 11h14M8 13.5h.01M16 13.5h.01',
  plus: 'M12 5v14M5 12h14',
  'arrow-in': 'M12 4v12M7 11l5 5 5-5M5 20h14',
  send: 'M12 20V8M7 13l5-5 5 5M5 4h14',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  wallet: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1zM4 7V6a2 2 0 0 1 2-2h10v3M16 13.5h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 8v5M12 16.5h.01M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  archive: 'M4 5h16v4H4zM5 9v10h14V9M10 13h4',
  move: 'M7 7h12M15 3l4 4-4 4M17 17H5M9 13l-4 4 4 4',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  chevron: 'M9 5l7 7-7 7',
  refresh: 'M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4',
  info: 'M12 11v6M12 7.5h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  split: 'M12 3v6M12 9l-6 6v6M12 9l6 6v6',
  restore: 'M4 12a8 8 0 1 0 2.3-5.7L4 8.5M4 4v4.5h4.5',
}

export function Icon({ name, size = 22, stroke = 1.9, className }: { name: Name, size?: number, stroke?: number, className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name]} />
    </svg>
  )
}

export const POCKET_ICONS: IconKey[] = ['food', 'home', 'savings', 'fun', 'bills', 'ride', 'travel', 'health', 'gift', 'study']
