import { useMemo, useState } from 'react'
import { AmountField, AssetToggle, Choice, Notice, PocketPicker, TopBar } from '../components/ui'
import { Icon } from '../components/Icon'
import { formatAmount, parseAmount, toInput, type Asset } from '../lib/amount'
import { addEntries, allocatedTotal, pocketBalance, setState, useStore } from '../lib/store'
import { useLiveWallet } from '../lib/useWallet'
import { walletFor } from './Home'
import { toast, type Go } from '../App'

type Mode = 'rule' | 'one' | 'custom'

export function MoneyIn({ go, pocketId, initialAsset }: { go: Go, pocketId?: string, initialAsset?: Asset }) {
  const s = useStore((x) => x)
  const live = useLiveWallet()
  const pockets = s.pockets.filter((p) => !p.archived)
  const [asset, setAsset] = useState<Asset>(initialAsset ?? s.viewAsset)
  const [mode, setMode] = useState<Mode>(pocketId ? 'one' : 'rule')
  const [amount, setAmount] = useState('')
  const [one, setOne] = useState<string | null>(pocketId ?? pockets[0]?.id ?? null)
  const [shares, setShares] = useState<Record<string, string>>(() => Object.fromEntries(pockets.map((p) => [p.id, String(p.share)])))
  const [custom, setCustom] = useState<Record<string, string>>({})

  const inWallet = walletFor(live, asset)
  const free = inWallet === null ? null : inWallet - allocatedTotal(s, asset)
  const units = parseAmount(amount, asset)
  const shareTotal = pockets.reduce((a, p) => a + (Number(shares[p.id]) || 0), 0)

  const plan = useMemo(() => {
    const rows: { id: string, units: bigint }[] = []
    if (mode === 'one') {
      if (one && units) rows.push({ id: one, units })
    }
    else if (mode === 'rule') {
      if (units && shareTotal > 0 && shareTotal <= 100) {
        let given = 0n
        const active = pockets.filter((p) => (Number(shares[p.id]) || 0) > 0)
        active.forEach((p, i) => {
          const pct = BigInt(Math.round((Number(shares[p.id]) || 0) * 100))
          // If the rule adds to 100%, the last pocket absorbs rounding so nothing is lost.
          const u = i === active.length - 1 && shareTotal === 100 ? units - given : (units * pct) / 10000n
          given += u
          rows.push({ id: p.id, units: u })
        })
      }
    }
    else {
      for (const p of pockets) {
        const u = custom[p.id] ? parseAmount(custom[p.id], asset) : 0n
        if (u && u > 0n) rows.push({ id: p.id, units: u })
      }
    }
    return rows
  }, [mode, one, units, shares, shareTotal, custom, pockets, asset])

  const total = plan.reduce((a, r) => a + r.units, 0n)
  const customInvalid = mode === 'custom' && pockets.some((p) => custom[p.id] && parseAmount(custom[p.id], asset) === null)
  const overFree = free !== null && total > free
  const ruleInvalid = mode === 'rule' && (shareTotal > 100 || shareTotal === 0)
  const canSubmit = total > 0n && !overFree && !customInvalid && !(mode === 'rule' && ruleInvalid)

  if (!pockets.length) {
    return <main><TopBar title="Money in" onBack={() => go({ name: 'home' })} /><div className="pad"><Notice tone="calm" title="Create a pocket first" action={<button className="btn btn-small btn-quiet" onClick={() => go({ name: 'edit' })}>New pocket</button>}>Money in needs somewhere to go.</Notice></div></main>
  }

  return (
    <main>
      <TopBar onBack={() => go(pocketId ? { name: 'pocket', id: pocketId } : { name: 'home' })} />
      <div className="pad form">
        <h1 className="display h-xl">Give every coin a job.</h1>
        <p className="lede">Split money that's already in your wallet. Nothing is sent, this is your plan for it.</p>
        <AssetToggle value={asset} onChange={(a) => { setAsset(a); setAmount(''); setCustom({}) }} />

        {free !== null ? (
          <div className="free-row">
            <span>Not in a pocket yet</span>
            <b>{formatAmount(free > 0n ? free : 0n, asset)} {asset}</b>
            {free > 0n && mode !== 'custom' && <button className="btn btn-small btn-foil" onClick={() => setAmount(toInput(free, asset))}>Use all</button>}
          </div>
        ) : (
          <Notice tone="calm" title="We can't see your wallet balance">
            {live.host === 'browser' ? 'Open Pockets in Nimiq Pay to check it. ' : 'Connect your wallet to check it. '}Only split money that has actually arrived.
          </Notice>
        )}

        <Choice label="How to split" value={mode} onChange={setMode} options={[{ v: 'rule', label: 'By my rule' }, { v: 'one', label: 'One pocket' }, { v: 'custom', label: 'Custom' }]} />

        {mode !== 'custom' && (
          <AmountField id="in-amt" label="Amount" value={amount} onChange={setAmount} asset={asset} invalid={!!amount && units === null} hint={amount && units === null ? 'Enter a valid amount.' : undefined} />
        )}

        {mode === 'one' && (
          <PocketPicker pockets={pockets} value={one} onChange={setOne} renderMeta={(p) => `${formatAmount(pocketBalance(s, p.id, asset), asset)} ${asset}`} />
        )}

        {plan.length > 0 && total > 0n && (
          <div className="splitbar" aria-hidden="true">
            {plan.map((r) => {
              const p = pockets.find((x) => x.id === r.id)!
              return <span key={r.id} className={`m-${p.color}`} style={{ flexGrow: Number((r.units * 1000n) / total) || 1 }} />
            })}
          </div>
        )}

        {mode === 'rule' && (
          <div className="split-list">
            {pockets.map((p) => {
              const row = plan.find((r) => r.id === p.id)
              return (
                <div key={p.id} className="split-row">
                  <span className={`split-sw m-${p.color}`} aria-hidden="true"><Icon name={p.icon} size={15} /></span>
                  <span className="split-name">{p.name}</span>
                  <span className="split-pct">
                    <input aria-label={`${p.name} percent`} inputMode="numeric" value={shares[p.id] ?? '0'} onChange={(e) => setShares({ ...shares, [p.id]: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })} />%
                  </span>
                  <span className="split-amt">{row ? `+${formatAmount(row.units, asset)}` : '—'}</span>
                </div>
              )
            })}
            <p className={`split-total ${shareTotal > 100 ? 'err' : ''}`}>
              {shareTotal === 100 ? 'Rule adds up to 100%.' : shareTotal > 100 ? `Rule adds up to ${shareTotal}%. Bring it down to 100%.` : shareTotal === 0 ? 'Give at least one pocket a share.' : `Rule adds up to ${shareTotal}%. The other ${100 - shareTotal}% stays out of your pockets.`}
            </p>
          </div>
        )}

        {mode === 'custom' && (
          <div className="split-list">
            {pockets.map((p) => (
              <div key={p.id} className="split-row">
                <span className={`split-sw m-${p.color}`} aria-hidden="true"><Icon name={p.icon} size={15} /></span>
                <span className="split-name">{p.name}</span>
                <span className="split-custom">
                  <input aria-label={`${p.name} amount`} inputMode="decimal" placeholder="0" value={custom[p.id] ?? ''} onChange={(e) => setCustom({ ...custom, [p.id]: e.target.value.replace(',', '.') })} />
                  <small>{asset}</small>
                </span>
              </div>
            ))}
          </div>
        )}

        {overFree && (
          <Notice tone="warn" title="That's more than you have unassigned">
            Only {formatAmount(free! > 0n ? free! : 0n, asset)} {asset} in your wallet isn't in a pocket yet. Pockets can only plan money you actually hold. Receive more in Nimiq Pay, or lower the amount.
          </Notice>
        )}
      </div>
      <div className="dock">
        <button className="btn btn-snow btn-block" disabled={!canSubmit} onClick={() => {
          addEntries(plan.map((r) => ({ pocketId: r.id, asset, delta: r.units.toString(), kind: 'in' as const })))
          if (mode === 'rule') setState((st) => ({ ...st, pockets: st.pockets.map((p) => (shares[p.id] !== undefined ? { ...p, share: Number(shares[p.id]) || 0 } : p)) }))
          toast(`${formatAmount(total, asset)} ${asset} split into ${plan.length} pocket${plan.length > 1 ? 's' : ''}`)
          go(pocketId ? { name: 'pocket', id: pocketId } : { name: 'home' })
        }}>
          {total > 0n ? `Put ${formatAmount(total, asset)} ${asset} in ${plan.length} pocket${plan.length > 1 ? 's' : ''}` : 'Enter an amount'}
        </button>
      </div>
    </main>
  )
}
