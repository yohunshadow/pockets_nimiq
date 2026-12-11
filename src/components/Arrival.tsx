import { useState } from 'react'
import { Icon } from './Icon'
import { PocketPicker, Sheet } from './ui'
import { formatAmount, type Asset } from '../lib/amount'
import { addEntries, dismissArrival, pocketBalance, type State } from '../lib/store'
import { ruleTotal, splitByRule } from '../lib/split'
import { toast, type Go } from '../App'

/** "+X NIM arrived" card on Home. Offers a one-tap split by the saved rule. Nothing is ever sent. */
export function ArrivalCard({ s, asset, amount, go }: { s: State, asset: Asset, amount: bigint, go: Go }) {
  const [oneOpen, setOneOpen] = useState(false)
  const pockets = s.pockets.filter((p) => !p.archived)
  const rows = pockets.map((p) => ({ id: p.id, share: p.share }))
  const total = ruleTotal(rows)
  const plan = splitByRule(amount, rows)
  const planned = plan.reduce((a, r) => a + r.units, 0n)
  const ruleOk = total > 0 && total <= 100

  function split() {
    addEntries(plan.map((r) => ({ pocketId: r.id, asset, delta: r.units.toString(), kind: 'in' as const, note: 'Auto-split by my rule' })))
    dismissArrival(asset)
    toast(`${formatAmount(planned, asset)} ${asset} split into ${plan.length} pocket${plan.length > 1 ? 's' : ''}`)
  }

  return (
    <section className="arrive" aria-label={`${formatAmount(amount, asset)} ${asset} arrived`}>
      <div className="arrive-head">
        <span className={`coin coin-${asset.toLowerCase()} lg`} aria-hidden="true" />
        <div className="grow">
          <p className="arrive-kicker">New money in your wallet</p>
          <p className="display arrive-amt">+{formatAmount(amount, asset)} <small>{asset} arrived</small></p>
        </div>
        <button className="icon-btn" aria-label="Later" onClick={() => later()}><Icon name="close" size={20} /></button>
      </div>

      {ruleOk ? (
        <>
          <div className="splitbar" aria-hidden="true">
            {plan.map((r) => {
              const p = pockets.find((x) => x.id === r.id)!
              return <span key={r.id} className={`m-${p.color}`} style={{ flexGrow: Number((r.units * 1000n) / (planned || 1n)) || 1 }} />
            })}
          </div>
          <ul className="arrive-rows">
            {plan.map((r) => {
              const p = pockets.find((x) => x.id === r.id)!
              return (
                <li key={r.id}>
                  <span className={`split-sw m-${p.color}`} aria-hidden="true"><Icon name={p.icon} size={13} /></span>
                  <span className="grow">{p.name} <span className="muted">{p.share}%</span></span>
                  <b>+{formatAmount(r.units, asset)}</b>
                </li>
              )
            })}
          </ul>
          {total < 100 && <p className="fine">Your rule adds up to {total}%. The other {formatAmount(amount - planned, asset)} {asset} stays out of your pockets.</p>}
          <button className="btn btn-snow btn-block" onClick={split}><Icon name="split" size={19} />Split by my rule</button>
        </>
      ) : (
        <p className="muted small">Your split rule adds up to {total}%. <button className="link-btn" onClick={() => go({ name: 'wallet' })}>Fix it in settings</button> for one-tap splits.</p>
      )}
      <div className="arrive-alt">
        <button className="btn btn-small btn-line" onClick={() => setOneOpen(true)}>One pocket</button>
        <button className="btn btn-small btn-line" onClick={() => go({ name: 'in', asset, mode: 'custom' })}>Custom</button>
        <button className="btn btn-small btn-line" onClick={() => later()}>Later</button>
      </div>
      <OneSheet open={oneOpen} onClose={() => setOneOpen(false)} s={s} asset={asset} amount={amount} />
    </section>
  )

  function later() {
    dismissArrival(asset)
    toast(`Okay. It stays under "Not in a pocket" until you split it.`)
  }
}

function OneSheet({ open, onClose, s, asset, amount }: { open: boolean, onClose: () => void, s: State, asset: Asset, amount: bigint }) {
  const pockets = s.pockets.filter((p) => !p.archived)
  const [pick, setPick] = useState<string | null>(null)
  const chosen = pick ?? pockets[0]?.id ?? null
  const name = pockets.find((p) => p.id === chosen)?.name ?? ''
  return (
    <Sheet open={open} onClose={onClose} title="Put it in one pocket">
      <p className="muted">All {formatAmount(amount, asset)} {asset} goes to the pocket you pick.</p>
      <PocketPicker pockets={pockets} value={chosen} onChange={setPick} renderMeta={(p) => `${formatAmount(pocketBalance(s, p.id, asset), asset)} ${asset}`} />
      <button className="btn btn-snow btn-block" disabled={!chosen} onClick={() => {
        addEntries([{ pocketId: chosen!, asset, delta: amount.toString(), kind: 'in', note: 'New money in' }])
        dismissArrival(asset)
        onClose()
        toast(`${formatAmount(amount, asset)} ${asset} put in ${name}`)
      }}>
        Put {formatAmount(amount, asset)} {asset} in {name}
      </button>
    </Sheet>
  )
}
