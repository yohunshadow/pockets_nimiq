import { useState } from 'react'
import { Icon } from '../components/Icon'
import { AmountField, AssetToggle, Choice, EnvelopeFace, Money, Notice, PocketPicker, Sheet, TopBar } from '../components/ui'
import { formatAmount, parseAmount, type Asset } from '../lib/amount'
import { shortAddress } from '../lib/address'
import { addEntries, archivePocket, counts, pocketBalance, spentThisMonth, useStore, type Entry } from '../lib/store'
import { explorerUrl } from '../lib/wallet'
import type { Go } from '../App'

const when = (ts: number) => {
  const d = new Date(ts)
  const today = new Date()
  const sameDay = d.toDateString() === today.toDateString()
  return sameDay ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

export function EntryRow({ entry, showPocket }: { entry: Entry, showPocket?: boolean }) {
  const pockets = useStore((s) => s.pockets)
  const pocket = pockets.find((p) => p.id === entry.pocketId)
  const other = pockets.find((p) => p.id === entry.otherPocketId)
  const delta = BigInt(entry.delta)
  let title = ''
  let icon: 'arrow-in' | 'send' | 'move' | 'alert' | 'archive' = 'arrow-in'
  switch (entry.kind) {
    case 'in': title = 'Money in'; icon = 'arrow-in'; break
    case 'pay': title = `Paid ${shortAddress(entry.pay?.recipient ?? '')}`; icon = 'send'; break
    case 'move': title = delta > 0n ? `Moved from ${other?.name ?? 'pocket'}` : `Moved to ${other?.name ?? 'pocket'}`; icon = 'move'; break
    case 'outside': title = 'Spent outside Pockets'; icon = 'alert'; break
    case 'release': title = 'Back to main balance'; icon = 'archive'; break
  }
  const status = entry.pay?.status
  return (
    <li className={`entry ${!counts(entry) ? 'struck' : ''}`}>
      <span className={`entry-ico ${delta > 0n ? 'pos' : 'neg'} ${pocket ? `m-${pocket.color}` : ''}`}><Icon name={icon} size={17} /></span>
      <span className="entry-main">
        <span className="entry-title">{title}</span>
        <span className="entry-meta">
          {showPocket && pocket ? `${pocket.name}, ` : ''}{when(entry.ts)}
          {entry.note && entry.kind !== 'outside' && entry.kind !== 'release' ? `, ${entry.note}` : ''}
        </span>
        {status && (
          <span className={`pill pill-${status}`}>
            {status === 'submitted' ? (entry.asset === 'USDT' ? 'Confirming on Polygon' : 'Sent to the Nimiq network') : status === 'confirmed' ? 'Confirmed' : 'Failed on-chain, not deducted'}
            {entry.pay?.txHash && <a href={explorerUrl(entry.asset, entry.pay.txHash)} target="_blank" rel="noreferrer" aria-label="View transaction"><Icon name="external" size={13} /></a>}
          </span>
        )}
      </span>
      <span className={`entry-amt ${delta > 0n ? 'pos' : ''}`}>{formatAmount(delta, entry.asset, { sign: true })}<small> {entry.asset}</small></span>
    </li>
  )
}

export function PocketDetail({ id, go }: { id: string, go: Go }) {
  const s = useStore((x) => x)
  const p = s.pockets.find((x) => x.id === id)
  const [asset, setAsset] = useState<Asset>(s.viewAsset)
  const [moveOpen, setMoveOpen] = useState(false)
  const [returnOpen, setReturnOpen] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  if (!p) return <main><TopBar title="Pocket" onBack={() => go({ name: 'home' })} /><div className="pad"><Notice tone="calm" title="This pocket no longer exists." /></div></main>
  const left = pocketBalance(s, p.id, asset)
  const other: Asset = asset === 'NIM' ? 'USDT' : 'NIM'
  const otherLeft = pocketBalance(s, p.id, other)
  const target = p.target && p.target.asset === asset ? BigInt(p.target.amount) : null
  const spent = spentThisMonth(s, p.id, asset)
  const entries = s.entries.filter((e) => e.pocketId === p.id && e.asset === asset).sort((a, b) => b.ts - a.ts)
  const pct = target && target > 0n ? Math.min(100, Number((left * 100n) / target)) : null

  return (
    <main className="detail">
      <TopBar onBack={() => go({ name: 'home' })} right={<button className="icon-btn" onClick={() => go({ name: 'edit', id: p.id })} aria-label="Edit pocket"><Icon name="edit" /></button>} />
      <div className="pad">
        <EnvelopeFace pocket={p} className="env-hero">
          <span className="hero-row">
            <span className="hero-name"><Icon name={p.icon} size={18} /><span className="hero-title" role="heading" aria-level={1}>{p.name}</span></span>
            <AssetToggle value={asset} onChange={setAsset} />
          </span>
          <span className="hero-body">
            <span className="hero-label">{p.archived ? 'Archived' : 'Left in this pocket'}</span>
            <span className="display hero-amt"><Money units={left} asset={asset} /></span>
            {pct !== null && <span className="bar bar-lg"><span style={{ transform: `scaleX(${pct / 100})` }} /></span>}
            <span className="hero-sub">
              {target ? `Budget ${formatAmount(target, asset)} ${asset}. ` : ''}
              {spent > 0n ? `${formatAmount(spent, asset)} ${asset} spent this month.` : 'Nothing spent this month.'}
              {otherLeft !== 0n ? ` Also ${formatAmount(otherLeft, other)} ${other}.` : ''}
            </span>
          </span>
        </EnvelopeFace>

        {!p.archived && (
          <div className="round-actions">
            <button className="round round-snow" onClick={() => go({ name: 'pay', pocketId: p.id, asset })} disabled={left <= 0n}>
              <span className="round-ico"><Icon name="send" /></span><span className="round-label">Pay</span>
            </button>
            <button className="round" onClick={() => go({ name: 'in', pocketId: p.id, asset })}>
              <span className="round-ico"><Icon name="arrow-in" /></span><span className="round-label">Add</span>
            </button>
            <button className="round" onClick={() => setMoveOpen(true)}>
              <span className="round-ico"><Icon name="move" /></span><span className="round-label">Move</span>
            </button>
            <button className="round" onClick={() => setReturnOpen(true)} disabled={left <= 0n}>
              <span className="round-ico"><Icon name="archive" /></span><span className="round-label">Return</span>
            </button>
          </div>
        )}
        {left <= 0n && !p.archived && (
          <Notice tone="calm" title={`${p.name} is empty for ${asset}`}>Add money in, or move some from another pocket before paying from it.</Notice>
        )}

        <div className="section-head"><h2 className="display">History</h2><span className="muted small">{asset}</span></div>
        {entries.length === 0 ? (
          <p className="muted empty-line">Nothing here yet. Money you add and payments from {p.name} land here.</p>
        ) : (
          <ul className="history">{entries.map((e) => <EntryRow key={e.id} entry={e} />)}</ul>
        )}

        {!p.archived && (
          <div className="danger-zone">
            {confirmArchive ? (
              <Notice tone="warn" title={`Archive ${p.name}?`} action={<div className="row-gap"><button className="btn btn-small btn-quiet" onClick={() => { archivePocket(p.id); go({ name: 'home' }) }}>Archive</button><button className="btn btn-small btn-line" onClick={() => setConfirmArchive(false)}>Keep it</button></div>}>
                What's left goes back to "not in a pocket". It stays in your wallet and the history is kept. Restore it from Wallet.
              </Notice>
            ) : (
              <button className="link-btn muted" onClick={() => setConfirmArchive(true)}><Icon name="archive" size={18} /> Archive pocket</button>
            )}
          </div>
        )}
      </div>
      <MoveSheet open={moveOpen} onClose={() => setMoveOpen(false)} toId={p.id} asset={asset} />
      <ReturnSheet open={returnOpen} onClose={() => setReturnOpen(false)} pocketId={p.id} asset={asset} />
    </main>
  )
}

export function MoveSheet({ open, onClose, toId, asset, suggest }: { open: boolean, onClose: () => void, toId: string, asset: Asset, suggest?: bigint }) {
  const s = useStore((x) => x)
  const to = s.pockets.find((p) => p.id === toId)
  const sources = s.pockets.filter((p) => !p.archived && p.id !== toId && pocketBalance(s, p.id, asset) > 0n)
  const [from, setFrom] = useState<string | null>(null)
  const [dir, setDir] = useState<'in' | 'out'>('in')
  const [amount, setAmount] = useState(suggest ? formatAmount(suggest, asset, { exact: true }).replace(/,/g, '') : '')
  const others = dir === 'in' ? sources : s.pockets.filter((p) => !p.archived && p.id !== toId)
  const chosen = from && others.some((o) => o.id === from) ? from : others[0]?.id ?? null
  const units = parseAmount(amount, asset)
  const sourceId = dir === 'in' ? chosen : toId
  const sourceBal = sourceId ? pocketBalance(s, sourceId, asset) : 0n
  const tooMuch = units !== null && units > sourceBal
  if (!to) return null
  return (
    <Sheet open={open} onClose={onClose} title="Move between pockets">
      <Choice label="Direction" value={dir} onChange={setDir} options={[{ v: 'in', label: `Into ${to.name}` }, { v: 'out', label: `Out of ${to.name}` }]} />
      <p className="field-label">{dir === 'in' ? 'Take it from' : 'Put it in'}</p>
      {others.length === 0 ? <p className="muted">{dir === 'in' ? `No other pocket has ${asset} to move.` : 'Create another pocket first.'}</p> : (
        <PocketPicker pockets={others} value={chosen} onChange={setFrom} renderMeta={(p) => `${formatAmount(pocketBalance(s, p.id, asset), asset)} ${asset}`} />
      )}
      <AmountField id="move-amt" size="inline" label="Amount" value={amount} onChange={setAmount} asset={asset} invalid={tooMuch}
        hint={tooMuch ? `Only ${formatAmount(sourceBal, asset)} ${asset} available there.` : <button className="link-btn" onClick={() => setAmount(formatAmount(sourceBal, asset, { exact: true }).replace(/,/g, ''))}>Use all {formatAmount(sourceBal, asset)} {asset}</button>} />
      <button className="btn btn-snow btn-block" disabled={!chosen || !units || units <= 0n || tooMuch} onClick={() => {
        const a = dir === 'in' ? chosen! : toId
        const b = dir === 'in' ? toId : chosen!
        addEntries([
          { pocketId: a, asset, delta: (-units!).toString(), kind: 'move', otherPocketId: b },
          { pocketId: b, asset, delta: units!.toString(), kind: 'move', otherPocketId: a },
        ])
        setAmount('')
        onClose()
      }}>Move {units ? `${formatAmount(units, asset)} ${asset}` : ''}</button>
      <p className="fine">Moving only changes your plan. No transaction is sent.</p>
    </Sheet>
  )
}

export function ReturnSheet({ open, onClose, pocketId, asset }: { open: boolean, onClose: () => void, pocketId: string, asset: Asset }) {
  const s = useStore((x) => x)
  const p = s.pockets.find((x) => x.id === pocketId)
  const [amount, setAmount] = useState('')
  const bal = pocketBalance(s, pocketId, asset)
  const units = parseAmount(amount, asset)
  const tooMuch = units !== null && units > bal
  if (!p) return null
  return (
    <Sheet open={open} onClose={onClose} title="Back to main balance">
      <p className="muted">Take money out of {p.name} and put it back in "Not in a pocket", your main balance. You can split it again anytime.</p>
      <AmountField id="return-amt" size="inline" label="Amount" value={amount} onChange={setAmount} asset={asset} invalid={tooMuch}
        hint={tooMuch ? `Only ${formatAmount(bal, asset)} ${asset} in ${p.name}.` : <button className="link-btn" onClick={() => setAmount(formatAmount(bal, asset, { exact: true }).replace(/,/g, ''))}>Use all {formatAmount(bal, asset)} {asset}</button>} />
      <button className="btn btn-snow btn-block" disabled={!units || units <= 0n || tooMuch} onClick={() => {
        addEntries([{ pocketId, asset, delta: (-units!).toString(), kind: 'release', note: 'Back to main balance' }])
        setAmount('')
        onClose()
      }}>Return {units ? `${formatAmount(units, asset)} ${asset}` : ''}</button>
      <p className="fine">This only changes your plan. No transaction is sent, the money never left your wallet.</p>
    </Sheet>
  )
}
