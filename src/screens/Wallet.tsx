import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Icon } from '../components/Icon'
import { Notice, PocketGlyph, Sheet, TopBar } from '../components/ui'
import { formatAmount } from '../lib/amount'
import { normalizeNimAddress } from '../lib/address'
import { autoSplitOn, resetAll, restorePocket, saveShares, setAutoSplit, setWallet, useStore, type State } from '../lib/store'
import { ruleTotal } from '../lib/split'
import { BackupSheet } from '../components/Backup'
import { linkEvm, linkNim, refreshBalances, useLiveWallet } from '../lib/useWallet'
import { formatPol, hasEthereum } from '../lib/wallet'
import { toast, type Go } from '../App'

function copy(text: string) {
  navigator.clipboard?.writeText(text).then(() => toast('Copied'), () => toast('Copy failed, long-press to select'))
}

export function Wallet({ go }: { go: Go }) {
  const s = useStore((x) => x)
  const live = useLiveWallet()
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [receive, setReceive] = useState<null | 'NIM' | 'USDT'>(null)
  const [qr, setQr] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)
  const [ruleOpen, setRuleOpen] = useState(false)
  const [backupOpen, setBackupOpen] = useState(false)
  const open = s.pockets.filter((p) => !p.archived)
  const shareTotal = open.reduce((a, p) => a + p.share, 0)
  const archived = s.pockets.filter((p) => p.archived)
  const nimAddr = s.wallet.nimAddresses[0]

  useEffect(() => {
    const value = receive === 'NIM' && nimAddr ? `nimiq:${nimAddr.replace(/\s/g, '')}` : receive === 'USDT' && s.wallet.evmAddress ? s.wallet.evmAddress : ''
    if (!value) { setQr(''); return }
    QRCode.toDataURL(value, { margin: 1, width: 440, color: { dark: '#1F2348', light: '#F8F8F8' } }).then(setQr).catch(() => setQr(''))
  }, [receive, nimAddr, s.wallet.evmAddress])

  async function run(fn: () => Promise<{ ok: boolean, message?: string }>) {
    setBusy(true)
    const r = await fn()
    setMsg(r.ok ? null : r.message ?? null)
    setBusy(false)
  }

  const shareUrl = `https://nimpay.app/miniapps/open/${location.host}`

  return (
    <main>
      <TopBar title="Wallet" onBack={() => go({ name: 'home' })} right={<button className="icon-btn" onClick={() => refreshBalances()} aria-label="Refresh balances"><Icon name="refresh" className={live.loading ? 'spin' : ''} /></button>} />
      <div className="pad">
        {live.host === 'browser' && <Notice tone="calm" title="You're in a regular browser">Open this page in Nimiq Pay (Mini Apps, then enter its URL) to connect your wallet and pay.</Notice>}
        {live.host === 'nimiq-pay' && live.network === 'testnet' && <Notice tone="info" title="Nimiq testnet">NIM payments use test NIM. USDT stays on Polygon mainnet.</Notice>}

        <section className="wallet-card">
          <div className="wallet-head">
            <span className="coin coin-nim lg" aria-hidden="true" />
            <div><b>NIM</b><span className="muted small">Nimiq {live.network}{live.consensus === false ? ', connecting to network…' : ''}</span></div>
            <span className="wallet-bal">{live.nim !== null ? `${formatAmount(live.nim, 'NIM')} NIM` : '—'}</span>
          </div>
          {s.wallet.nimAddresses.length ? (
            <>
              {s.wallet.nimAddresses.map((a) => <p key={a} className="mono addr">{normalizeNimAddress(a)}</p>)}
              <div className="row-gap">
                <button className="btn btn-small btn-quiet" onClick={() => setReceive('NIM')}>Receive NIM</button>
                <button className="btn btn-small btn-line" onClick={() => copy(nimAddr)}><Icon name="copy" size={16} /> Copy</button>
              </div>
            </>
          ) : (
            <button className="btn btn-snow btn-block" disabled={busy || live.host !== 'nimiq-pay'} onClick={() => run(linkNim)}>Connect NIM wallet</button>
          )}
        </section>

        <section className="wallet-card">
          <div className="wallet-head">
            <span className="coin coin-usdt lg" aria-hidden="true" />
            <div><b>USDT</b><span className="muted small">on Polygon{live.pol !== null ? `, ${formatPol(live.pol)} POL for fees` : ''}</span></div>
            <span className="wallet-bal">{live.usdt !== null ? `${formatAmount(live.usdt, 'USDT')} USDT` : '—'}</span>
          </div>
          {s.wallet.evmAddress ? (
            <>
              <p className="mono addr">{s.wallet.evmAddress}</p>
              <div className="row-gap">
                <button className="btn btn-small btn-quiet" onClick={() => setReceive('USDT')}>Receive USDT</button>
                <button className="btn btn-small btn-line" onClick={() => copy(s.wallet.evmAddress!)}><Icon name="copy" size={16} /> Copy</button>
              </div>
            </>
          ) : (
            <button className="btn btn-snow btn-block" disabled={busy || !hasEthereum()} onClick={() => run(linkEvm)}>Connect USDT wallet</button>
          )}
        </section>
        {msg && <Notice tone="calm">{msg}</Notice>}
        {live.error && <Notice tone="warn">{live.error} Pull to refresh or try again in a moment.</Notice>}

        <Notice tone="info" title="How Pockets handles your money">
          Pockets never holds funds and never sees your keys. Your NIM and USDT stay in your Nimiq Pay wallet. Pockets only remembers how you've split them, on this device. Every payment is approved by you in Nimiq Pay.
        </Notice>

        {archived.length > 0 && (
          <>
            <div className="section-head"><h2>Archived pockets</h2></div>
            <ul className="plain-list">
              {archived.map((p) => (
                <li key={p.id} className="plain-row">
                  <PocketGlyph icon={p.icon} color={p.color} size={34} />
                  <span className="grow">{p.name}</span>
                  <button className="btn btn-small btn-line" onClick={() => { restorePocket(p.id); toast(`${p.name} restored`) }}><Icon name="restore" size={16} /> Restore</button>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="section-head"><h2>Auto-split</h2></div>
        <section className="wallet-card">
          <label className="check-line">
            <input type="checkbox" checked={autoSplitOn(s)} onChange={(e) => { setAutoSplit(e.target.checked); toast(e.target.checked ? 'Auto-split on' : 'Auto-split off') }} />
            <span><b className="on-dark">Offer to split new money when it arrives</b><br />When your NIM or USDT balance goes up, Pockets shows what came in and splits it by your rule in one tap. Nothing is sent.</span>
          </label>
          <div className="rule-sum" aria-label="Your split rule">
            {open.filter((p) => p.share > 0).map((p) => <span key={p.id} className="rule-chip"><span className={`rule-dot m-${p.color}`} aria-hidden="true" />{p.name} {p.share}%</span>)}
            {shareTotal === 0 && <span className="muted small">No rule yet. Give at least one pocket a share.</span>}
          </div>
          {shareTotal > 100 && <p className="field-hint err">Your rule adds up to {shareTotal}%. Bring it down to 100%.</p>}
          <button className="btn btn-small btn-quiet" disabled={!open.length} onClick={() => setRuleOpen(true)}><Icon name="split" size={16} />Edit split rule</button>
        </section>

        <div className="section-head"><h2>More</h2></div>
        <ul className="plain-list">
          <li className="plain-row"><span className="grow">Share Pockets</span><button className="btn btn-small btn-line" onClick={() => copy(shareUrl)}><Icon name="copy" size={16} /> Copy link</button></li>
          <li className="plain-row"><span className="grow">Back up or restore<span className="muted small row-sub">File, QR code or a code to paste. No keys.</span></span><button className="btn btn-small btn-line" onClick={() => setBackupOpen(true)}>Backup</button></li>
          {(s.wallet.nimAddresses.length > 0 || s.wallet.evmAddress) && (
            <li className="plain-row"><span className="grow">Forget connected addresses</span><button className="btn btn-small btn-line" onClick={() => { setWallet({ nimAddresses: [], evmAddress: undefined }); location.reload() }}>Forget</button></li>
          )}
          <li className="plain-row"><span className="grow">Start over</span><button className="btn btn-small btn-line danger" onClick={() => setConfirmReset(true)}>Reset</button></li>
        </ul>
        {confirmReset && (
          <Notice tone="warn" title="Delete all pockets and history on this device?" action={<div className="row-gap"><button className="btn btn-small btn-quiet" onClick={() => { resetAll(); location.reload() }}>Delete</button><button className="btn btn-small btn-line" onClick={() => setConfirmReset(false)}>Cancel</button></div>}>
            Your wallet and funds are not affected.
          </Notice>
        )}
        <p className="footnote"><img src="/nimiq-hexagon.svg" alt="" width={14} height={13} /> Pockets is an independent, open-source (MIT) Mini App for Nimiq Pay.</p>
      </div>

      {ruleOpen && <RuleSheet onClose={() => setRuleOpen(false)} s={s} />}
      {backupOpen && <BackupSheet open onClose={() => setBackupOpen(false)} />}

      <Sheet open={!!receive} onClose={() => setReceive(null)} title={`Receive ${receive ?? ''}`}>
        <p className="muted">{receive === 'NIM' ? 'Ask the sender to pay this Nimiq address.' : 'Only send USDT on Polygon to this address.'} Then split it into pockets with Money in.</p>
        {qr && <img className="qr" src={qr} alt={`QR code for your ${receive} address`} />}
        <p className="mono addr center">{receive === 'NIM' ? normalizeNimAddress(nimAddr ?? '') : s.wallet.evmAddress}</p>
        <button className="btn btn-snow btn-block" onClick={() => copy(receive === 'NIM' ? nimAddr : s.wallet.evmAddress!)}>Copy address</button>
      </Sheet>
    </main>
  )
}

function RuleSheet({ onClose, s }: { onClose: () => void, s: State }) {
  const pockets = s.pockets.filter((p) => !p.archived)
  const [shares, setShares] = useState<Record<string, string>>(() => Object.fromEntries(pockets.map((p) => [p.id, String(p.share)])))
  const total = ruleTotal(pockets.map((p) => ({ id: p.id, share: Number(shares[p.id]) || 0 })))
  return (
    <Sheet open onClose={onClose} title="Split rule">
      <p className="muted">How new money is shared between your pockets. Used by auto-split and by "By my rule" in Money in.</p>
      <div className="split-list">
        {pockets.map((p) => (
          <div key={p.id} className="split-row">
            <span className={`split-sw m-${p.color}`} aria-hidden="true"><Icon name={p.icon} size={15} /></span>
            <span className="split-name">{p.name}</span>
            <span className="split-pct">
              <input aria-label={`${p.name} percent`} inputMode="numeric" value={shares[p.id] ?? '0'} onChange={(e) => setShares({ ...shares, [p.id]: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })} />%
            </span>
          </div>
        ))}
        <p className={`split-total ${total > 100 ? 'err' : ''}`}>
          {total === 100 ? 'Rule adds up to 100%.' : total > 100 ? `Rule adds up to ${total}%. Bring it down to 100%.` : total === 0 ? 'Give at least one pocket a share.' : `Rule adds up to ${total}%. The other ${100 - total}% stays out of your pockets.`}
        </p>
      </div>
      <button className="btn btn-snow btn-block" disabled={total === 0 || total > 100} onClick={() => {
        saveShares(Object.fromEntries(pockets.map((p) => [p.id, Number(shares[p.id]) || 0])))
        onClose()
        toast('Split rule saved')
      }}>Save rule</button>
    </Sheet>
  )
}
