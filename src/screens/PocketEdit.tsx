import { useState } from 'react'
import { Icon, POCKET_ICONS } from '../components/Icon'
import { AmountField, AssetToggle, COLORS, EnvelopeFace, TopBar } from '../components/ui'
import { parseAmount, toInput, type Asset } from '../lib/amount'
import { uid, upsertPocket, useStore, type ColorKey, type IconKey } from '../lib/store'
import type { Go } from '../App'

export function PocketEdit({ id, go }: { id?: string, go: Go }) {
  const s = useStore((x) => x)
  const existing = id ? s.pockets.find((p) => p.id === id) : undefined
  const [name, setName] = useState(existing?.name ?? '')
  const [color, setColor] = useState<ColorKey>(existing?.color ?? 'gold')
  const [icon, setIcon] = useState<IconKey>(existing?.icon ?? 'savings')
  const [targetAsset, setTargetAsset] = useState<Asset>(existing?.target?.asset ?? s.viewAsset)
  const [target, setTarget] = useState(existing?.target ? toInput(BigInt(existing.target.amount), existing.target.asset) : '')
  const [share, setShare] = useState(String(existing?.share ?? 0))
  const targetUnits = target.trim() ? parseAmount(target, targetAsset) : 0n
  const shareNum = Number(share)
  const nameOk = name.trim().length > 0 && name.trim().length <= 24
  const dup = s.pockets.some((p) => !p.archived && p.id !== id && p.name.trim().toLowerCase() === name.trim().toLowerCase())
  const valid = nameOk && !dup && targetUnits !== null && Number.isFinite(shareNum) && shareNum >= 0 && shareNum <= 100
  const back = () => go(existing ? { name: 'pocket', id: existing.id } : { name: 'home' })

  return (
    <main>
      <TopBar title={existing ? 'Edit pocket' : 'New pocket'} onBack={back} />
      <div className="pad form">
        <EnvelopeFace pocket={{ color, icon, name }} className="env-preview">
          <span className="lip"><span className="lip-name"><Icon name={icon} size={16} />{name.trim() || 'Pocket name'}</span></span>
          <span className="env-foot"><span className="env-sub">{targetUnits && targetUnits > 0n ? `Budget ${target} ${targetAsset}` : 'Live preview'}</span></span>
        </EnvelopeFace>
        <div className="field">
          <label htmlFor="p-name">Name</label>
          <input id="p-name" value={name} maxLength={24} placeholder="e.g. Groceries" onChange={(e) => setName(e.target.value)} />
          {dup && <div className="field-hint err">You already have a pocket with this name.</div>}
        </div>
        <div className="field">
          <span className="field-label">Color</span>
          <div className="swatches" role="radiogroup" aria-label="Color">
            {COLORS.map((c) => (
              <button key={c.key} role="radio" aria-checked={color === c.key} aria-label={c.label} className={`swatch m-${c.key} ${color === c.key ? 'on' : ''}`} onClick={() => setColor(c.key)}>
                {color === c.key && <Icon name="check" size={16} stroke={2.8} />}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="field-label">Icon</span>
          <div className="icons" role="radiogroup" aria-label="Icon">
            {POCKET_ICONS.map((k) => (
              <button key={k} role="radio" aria-checked={icon === k} aria-label={k} className={`icon-choice ${icon === k ? 'on' : ''}`} onClick={() => setIcon(k)}>
                <Icon name={k} size={22} />
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="field-label">Monthly budget or goal (optional)</span>
          <AssetToggle value={targetAsset} onChange={setTargetAsset} />
        </div>
        <AmountField id="p-target" size="inline" label="Amount" value={target} onChange={setTarget} asset={targetAsset} invalid={targetUnits === null}
          hint={targetUnits === null ? 'Enter a valid amount.' : 'Shows a progress bar of what is left against this amount.'} />
        <div className="field">
          <label htmlFor="p-share">Share of each money-in</label>
          <div className="amount-input">
            <input id="p-share" inputMode="numeric" value={share} onChange={(e) => setShare(e.target.value.replace(/[^\d]/g, '').slice(0, 3))} />
            <span className="amount-unit">%</span>
          </div>
          <div className="field-hint">Used when you split money in "by my rule". You can change it there too.</div>
        </div>
      </div>
      <div className="dock">
        <button className="btn btn-snow btn-block" disabled={!valid} onClick={() => {
          const pid = existing?.id ?? uid()
          upsertPocket({
            id: pid,
            name: name.trim(),
            color,
            icon,
            share: shareNum,
            target: targetUnits && targetUnits > 0n ? { asset: targetAsset, amount: targetUnits.toString() } : undefined,
            archived: existing?.archived ?? false,
            createdAt: existing?.createdAt ?? Date.now(),
          })
          go({ name: 'pocket', id: pid })
        }}>{existing ? 'Save changes' : 'Create pocket'}</button>
      </div>
    </main>
  )
}
