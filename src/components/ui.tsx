import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'
import { formatAmount, type Asset } from '../lib/amount'
import type { ColorKey, IconKey, Pocket } from '../lib/store'

export const COLORS: { key: ColorKey, label: string }[] = [
  { key: 'gold', label: 'Gold foil' },
  { key: 'space', label: 'Space blue' },
  { key: 'ocean', label: 'Ocean' },
  { key: 'sky', label: 'Sky' },
  { key: 'mint', label: 'Mint' },
  { key: 'carrot', label: 'Carrot' },
  { key: 'red', label: 'Ruby' },
]

export function TopBar({ title, onBack, right }: { title?: string, onBack?: () => void, right?: ReactNode }) {
  return (
    <header className="topbar">
      {onBack ? <button className="icon-btn" onClick={onBack} aria-label="Back"><Icon name="back" /></button> : <span className="icon-btn-spacer" />}
      {title ? <h1 className="topbar-title">{title}</h1> : <span className="grow" />}
      {right ?? <span className="icon-btn-spacer" />}
    </header>
  )
}

/** Two-word currency switch. Typographic, not a pill segment. */
export function AssetToggle({ value, onChange, label = 'Currency' }: { value: Asset, onChange: (a: Asset) => void, label?: string }) {
  return (
    <div className="cur" role="radiogroup" aria-label={label}>
      {(['NIM', 'USDT'] as Asset[]).map((a) => (
        <button key={a} role="radio" aria-checked={value === a} className={`cur-btn ${value === a ? 'on' : ''}`} onClick={() => onChange(a)}>
          <span className={`coin coin-${a.toLowerCase()}`} aria-hidden="true" />{a}
        </button>
      ))}
    </div>
  )
}

export function Choice<T extends string>({ value, onChange, options, label }: { value: T, onChange: (v: T) => void, options: { v: T, label: string }[], label: string }) {
  return (
    <div className="choice" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} role="radio" aria-checked={value === o.v} className={`choice-btn ${value === o.v ? 'on' : ''}`} onClick={() => onChange(o.v)}>{o.label}</button>
      ))}
    </div>
  )
}

/** Small embossed glyph that sits on a pocket's material. */
export function PocketGlyph({ icon, color, size = 40 }: { icon: IconKey, color: ColorKey, size?: number }) {
  return (
    <span className={`glyph m-${color}`} style={{ width: size, height: size }} aria-hidden="true">
      <Icon name={icon} size={Math.round(size * 0.52)} />
    </span>
  )
}

/** A pocket drawn as a folded envelope. The flap and grain are CSS; content sits on the lip. */
export function EnvelopeFace({ pocket, children, className = '' }: { pocket: Pick<Pocket, 'color' | 'icon' | 'name'>, children?: ReactNode, className?: string }) {
  return (
    <span className={`env m-${pocket.color} ${className}`}>
      <span className="env-flap" aria-hidden="true" />
      <span className="env-grain" aria-hidden="true" />
      <span className="env-content">{children}</span>
    </span>
  )
}

/** Horizontal rail of envelope tabs to choose a pocket. */
export function PocketPicker({ pockets, value, onChange, renderMeta }: { pockets: Pocket[], value: string | null, onChange: (id: string) => void, renderMeta: (p: Pocket) => ReactNode }) {
  return (
    <div className="rail" role="radiogroup" aria-label="Pocket">
      {pockets.map((p) => (
        <button key={p.id} role="radio" aria-checked={value === p.id} className={`tab m-${p.color} ${value === p.id ? 'on' : ''}`} onClick={() => onChange(p.id)}>
          <span className="env-grain" aria-hidden="true" />
          <span className="tab-top"><Icon name={p.icon} size={16} /><span className="tab-name">{p.name}</span></span>
          <span className="tab-meta">{renderMeta(p)}</span>
        </button>
      ))}
    </div>
  )
}

export function Notice({ tone = 'info', title, children, action }: { tone?: 'info' | 'warn' | 'ok' | 'calm', title?: string, children?: ReactNode, action?: ReactNode }) {
  return (
    <div className={`note note-${tone}`} role={tone === 'warn' ? 'alert' : 'status'}>
      <span className="note-mark" aria-hidden="true"><Icon name={tone === 'warn' ? 'alert' : tone === 'ok' ? 'check' : 'info'} size={16} stroke={2.2} /></span>
      <div className="note-body">
        {title && <p className="note-title">{title}</p>}
        {children && <div className="note-text">{children}</div>}
        {action && <div className="note-action">{action}</div>}
      </div>
    </div>
  )
}

export function Sheet({ open, onClose, title, children, paper }: { open: boolean, onClose: () => void, title: string, children: ReactNode, paper?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    ref.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className={`sheet ${paper ? 'sheet-paper' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <span className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Hero amount input: the number is the interface. */
export function AmountField({ value, onChange, asset, label, id, invalid, hint, size = 'hero' }: { value: string, onChange: (v: string) => void, asset: Asset, label: string, id: string, invalid?: boolean, hint?: ReactNode, size?: 'hero' | 'inline' }) {
  return (
    <div className={`amt amt-${size} ${invalid ? 'invalid' : ''}`}>
      <label htmlFor={id} className="amt-label">{label}</label>
      <div className="amt-row">
        <input id={id} inputMode="decimal" autoComplete="off" placeholder="0" value={value} onChange={(e) => onChange(e.target.value.replace(',', '.'))} style={{ width: `${Math.max(1, value.length || 1) + 0.6}ch` }} />
        <span className="amt-unit">{asset}</span>
      </div>
      {hint && <div className="amt-hint">{hint}</div>}
    </div>
  )
}

export function Money({ units, asset, className, sign }: { units: bigint, asset: Asset, className?: string, sign?: boolean }) {
  return <span className={`money ${className ?? ''}`}>{formatAmount(units, asset, { sign })}<span className="money-unit">{asset}</span></span>
}
