import { useState } from 'react'
import { Icon } from '../components/Icon'
import { AssetToggle, EnvelopeFace, Money, Notice, PocketPicker, Sheet } from '../components/ui'
import { formatAmount, type Asset } from '../lib/amount'
import { addEntries, allocatedTotal, pocketBalance, setViewAsset, spentThisMonth, useStore, type State } from '../lib/store'
import { useLiveWallet } from '../lib/useWallet'
import type { Go } from '../App'
import { EntryRow } from './PocketDetail'
import { ArrivalCard } from '../components/Arrival'
import { offerable } from '../lib/arrival'
import { ASSETS } from '../lib/amount'

export function walletFor(live: ReturnType<typeof useLiveWallet>, asset: Asset) {
  return asset === 'NIM' ? live.nim : live.usdt
}

export function Home({ go }: { go: Go }) {
  const s = useStore((x) => x)
  const live = useLiveWallet()
  const asset = s.viewAsset
  const pockets = s.pockets.filter((p) => !p.archived)
  const allocated = allocatedTotal(s, asset)
  const inWallet = walletFor(live, asset)
  const unassigned = inWallet === null ? null : inWallet - allocated
  const linked = asset === 'NIM' ? s.wallet.nimAddresses.length > 0 : !!s.wallet.evmAddress
  const [fixOpen, setFixOpen] = useState(false)
  const arrivals = pockets.length ? ASSETS.map((a) => {
    const w = walletFor(live, a)
    return { asset: a, amount: offerable(BigInt(s.arrived?.[a] ?? '0'), w === null ? null : w - allocatedTotal(s, a)) }
  }).filter((x) => x.amount > 0n) : []
  const recent = [...s.entries].filter((e) => e.asset === asset).sort((a, b) => b.ts - a.ts).slice(0, 4)

  return (
    <main className="home">
      <header className="home-head">
        <span className="wordmark"><img src="/pockets-mark.svg" alt="" width={22} height={22} />Pockets</span>
        <button className="chip" onClick={() => go({ name: 'wallet' })}>
          <Icon name="wallet" size={17} />{linked ? 'Wallet' : 'Connect'}
        </button>
      </header>

      <section className="total">
        <AssetToggle value={asset} onChange={setViewAsset} label="Show pockets in" />
        <p className="total-label">Ready to spend across your pockets</p>
        <p className="display total-amount"><Money units={allocated} asset={asset} /></p>
        <dl className="total-stats">
          <div><dt>In your wallet</dt><dd>{inWallet === null ? (linked && live.loading ? 'Checking…' : 'Not connected') : `${formatAmount(inWallet, asset)} ${asset}`}</dd></div>
          <div><dt>Not in a pocket</dt><dd className={unassigned !== null && unassigned < 0n ? 'neg' : ''}>{unassigned === null ? '—' : `${formatAmount(unassigned, asset)} ${asset}`}</dd></div>
        </dl>
      </section>

      <div className="home-body">
        {arrivals.map((x) => <ArrivalCard key={x.asset} s={s} asset={x.asset} amount={x.amount} go={go} />)}
        {live.host === 'browser' && (
          <Notice tone="calm" title="Open Pockets in Nimiq Pay to pay">
            Here you can plan pockets. Connecting a wallet and paying needs Nimiq Pay.
          </Notice>
        )}
        {live.host === 'nimiq-pay' && !linked && (
          <Notice tone="info" title={`Connect your ${asset} wallet`} action={<button className="btn btn-quiet btn-small" onClick={() => go({ name: 'wallet' })}>Connect</button>}>
            So Pockets can see what isn't in a pocket yet. Your keys stay in Nimiq Pay.
          </Notice>
        )}
        {unassigned !== null && unassigned < 0n && (
          <Notice tone="warn" title="Your pockets plan more than your wallet holds" action={<button className="btn btn-quiet btn-small" onClick={() => setFixOpen(true)}>Sync pockets</button>}>
            Pockets add up to {formatAmount(allocated, asset)} {asset}, your wallet has {formatAmount(inWallet!, asset)}. You likely spent {formatAmount(-unassigned, asset)} {asset} outside Pockets. Take it out of a pocket to stay accurate.
          </Notice>
        )}
        {unassigned !== null && unassigned > 0n && pockets.length > 0 && !arrivals.some((x) => x.asset === asset) && (
          <Notice tone="ok" title={`${formatAmount(unassigned, asset)} ${asset} isn't in a pocket yet`} action={<button className="btn btn-quiet btn-small" onClick={() => go({ name: 'in' })}>Split it</button>} />
        )}

        <div className="section-head">
          <h2 className="display">Your pockets</h2>
          <span className="muted small">{pockets.length} open</span>
        </div>

        {pockets.length === 0 ? (
          <button className="slot slot-lg" onClick={() => go({ name: 'edit' })}>
            <Icon name="plus" size={20} /><span><b>No pockets yet</b><small>Make one for each thing your money is for</small></span>
          </button>
        ) : (
          <div className="stack">
            {pockets.map((p, i) => {
              const left = pocketBalance(s, p.id, asset)
              const target = p.target && p.target.asset === asset ? BigInt(p.target.amount) : null
              const spent = spentThisMonth(s, p.id, asset)
              const pct = target && target > 0n ? Math.min(100, Number((left * 100n) / target)) : null
              return (
                <button key={p.id} className={`pcard ${left === 0n ? 'is-empty' : ''}`} style={{ ['--i' as string]: i }} onClick={() => go({ name: 'pocket', id: p.id })} aria-label={`${p.name}, ${formatAmount(left, asset)} ${asset} left`}>
                  <EnvelopeFace pocket={p}>
                    <span className="lip">
                      <span className="lip-name"><Icon name={p.icon} size={16} />{p.name}</span>
                      <span className="lip-amt">{formatAmount(left, asset)}<small>{asset}</small></span>
                    </span>
                    <span className="env-foot">
                      <span className="env-sub">{left === 0n ? 'Empty. Add money in.' : target ? `left of ${formatAmount(target, asset)} ${asset}` : spent > 0n ? `${formatAmount(spent, asset)} ${asset} spent this month` : 'left to spend'}</span>
                      {pct !== null && <span className="bar"><span style={{ transform: `scaleX(${pct / 100})` }} /></span>}
                    </span>
                  </EnvelopeFace>
                </button>
              )
            })}
          </div>
        )}
        {pockets.length > 0 && (
          <button className="slot" onClick={() => go({ name: 'edit' })}><Icon name="plus" size={18} />New pocket</button>
        )}

        {recent.length > 0 && (
          <>
            <div className="section-head"><h2 className="display">Recent</h2></div>
            <ul className="history">
              {recent.map((e) => <EntryRow key={e.id} entry={e} showPocket />)}
            </ul>
          </>
        )}

        <p className="footnote">
          <img src="/nimiq-hexagon.svg" alt="" width={13} height={12} /> Runs inside Nimiq Pay. Non-custodial: Pockets never hold your money.
        </p>
      </div>

      <nav className="dock dock-split" aria-label="Main actions">
        <button className="btn btn-quiet" onClick={() => go({ name: 'in' })}><Icon name="arrow-in" size={19} />Money in</button>
        <button className="btn btn-snow" onClick={() => go({ name: 'pay' })} disabled={!pockets.length}><Icon name="send" size={19} />Pay</button>
      </nav>

      <FixSheet open={fixOpen} onClose={() => setFixOpen(false)} s={s} asset={asset} shortfall={unassigned !== null && unassigned < 0n ? -unassigned : 0n} />
    </main>
  )
}

function FixSheet({ open, onClose, s, asset, shortfall }: { open: boolean, onClose: () => void, s: State, asset: Asset, shortfall: bigint }) {
  const pockets = s.pockets.filter((p) => !p.archived && pocketBalance(s, p.id, asset) > 0n)
  const [pick, setPick] = useState<string | null>(null)
  const chosen = pick ?? pockets[0]?.id ?? null
  const bal = chosen ? pocketBalance(s, chosen, asset) : 0n
  const take = bal < shortfall ? bal : shortfall
  return (
    <Sheet open={open} onClose={onClose} title="Spent outside Pockets">
      <p className="muted">Which pocket did that money come out of? We'll take {formatAmount(shortfall, asset)} {asset} from it so your pockets match your wallet again.</p>
      <PocketPicker pockets={pockets} value={chosen} onChange={setPick} renderMeta={(p) => `${formatAmount(pocketBalance(s, p.id, asset), asset)} ${asset}`} />
      <button className="btn btn-snow btn-block" disabled={!chosen || take <= 0n} onClick={() => {
        addEntries([{ pocketId: chosen!, asset, delta: (-take).toString(), kind: 'outside', note: 'Spent outside Pockets' }])
        if (take >= shortfall) onClose()
      }}>
        Take {formatAmount(take, asset)} {asset}{take < shortfall ? ' (all of it)' : ''}
      </button>
    </Sheet>
  )
}
