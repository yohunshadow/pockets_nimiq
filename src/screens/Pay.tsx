import { useState } from 'react'
import { Icon } from '../components/Icon'
import { AmountField, AssetToggle, EnvelopeFace, Notice, PocketPicker, Sheet, TopBar } from '../components/ui'
import { formatAmount, parseAmount, type Asset } from '../lib/amount'
import { isEvmAddress, isNimAddress, normalizeNimAddress, parseRecipient, shortAddress, checksumEvm } from '../lib/address'
import { addEntries, getState, pocketBalance, uid, updatePayStatus, useStore, setState } from '../lib/store'
import { linkEvm, linkNim, refreshBalances, setChain, useLiveWallet } from '../lib/useWallet'
import { explorerUrl, evmChainId, fitTxData, formatPol, nimNetwork, payNim, payUsdt, POLYGON_CHAIN_ID, switchToPolygon, toPayError, waitForUsdtReceipt } from '../lib/wallet'
import { MoveSheet } from './PocketDetail'
import { walletFor } from './Home'
import { toast, type Go } from '../App'

type Phase =
  | { k: 'form' }
  | { k: 'waiting' }
  | { k: 'done', hash: string, entryId: string }
  | { k: 'cancelled' }
  | { k: 'failed', message: string, detail?: string }
  | { k: 'unknown', message: string }

/** Watches a submitted USDT payment and un-deducts the pocket if it fails on-chain. */
export async function trackUsdt(entryId: string, hash: `0x${string}`) {
  const result = await waitForUsdtReceipt(hash)
  if (result === 'pending') return
  updatePayStatus(entryId, result)
  if (result === 'failed') {
    const e = getState().entries.find((x) => x.id === entryId)
    const p = getState().pockets.find((x) => x.id === e?.pocketId)
    toast(`A USDT payment failed on Polygon. ${p?.name ?? 'The pocket'} was not charged.`)
  }
  refreshBalances()
}

export function Pay({ go, pocketId, initialAsset }: { go: Go, pocketId?: string, initialAsset?: Asset }) {
  const s = useStore((x) => x)
  const live = useLiveWallet()
  const pockets = s.pockets.filter((p) => !p.archived)
  const [asset, setAsset] = useState<Asset>(initialAsset ?? s.viewAsset)
  const [from, setFrom] = useState<string | null>(pocketId ?? pockets.find((p) => pocketBalance(s, p.id, initialAsset ?? s.viewAsset) > 0n)?.id ?? pockets[0]?.id ?? null)
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [onChainNote, setOnChainNote] = useState(false)
  const [review, setReview] = useState(false)
  const [phase, setPhase] = useState<Phase>({ k: 'form' })
  const [moveOpen, setMoveOpen] = useState(false)
  const [connectMsg, setConnectMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const pocket = pockets.find((p) => p.id === from) ?? null
  const left = pocket ? pocketBalance(s, pocket.id, asset) : 0n
  const units = parseAmount(amount, asset)
  const addr = recipient.trim()
  const addrOk = asset === 'NIM' ? isNimAddress(addr) : isEvmAddress(addr)
  const wrongType = addr && !addrOk && (asset === 'NIM' ? isEvmAddress(addr) : isNimAddress(addr))
  const ownAddress = asset === 'NIM'
    ? s.wallet.nimAddresses.some((a) => a.replace(/\s/g, '') === addr.replace(/\s/g, '').toUpperCase())
    : !!s.wallet.evmAddress && addr.toLowerCase() === s.wallet.evmAddress.toLowerCase()
  const over = units !== null && units > left
  const inWallet = walletFor(live, asset)
  const overWallet = units !== null && inWallet !== null && units > inWallet
  const linked = asset === 'NIM' ? s.wallet.nimAddresses.length > 0 : !!s.wallet.evmAddress
  const lowGas = asset === 'USDT' && live.pol !== null && live.pol === 0n
  const ready = !!pocket && addrOk && !!units && units > 0n && !over && !overWallet && !ownAddress
  const nimData = asset === 'NIM' && onChainNote ? fitTxData(`Pockets: ${pocket?.name ?? ''}${note.trim() ? ` - ${note.trim()}` : ''}`) : undefined

  function onRecipient(v: string) {
    const parsed = parseRecipient(v)
    // Payment-request links can carry an amount and message (nimiq:NQ..?amount=..&message=..).
    if (parsed.amount && !amount) setAmount(parsed.amount)
    if (parsed.message && !note) setNote(parsed.message)
    const a = parsed.address
    setRecipient(isNimAddress(a) ? normalizeNimAddress(a) : a)
    if (isNimAddress(a) && asset !== 'NIM') setAsset('NIM')
  }

  async function pasteRecipient() {
    try { onRecipient(await navigator.clipboard.readText()) }
    catch { document.getElementById('pay-to')?.focus() }
  }

  async function connect() {
    setBusy(true)
    const r = asset === 'NIM' ? await linkNim() : await linkEvm()
    setConnectMsg(r.ok ? null : r.message ?? null)
    setBusy(false)
  }

  async function doSwitch() {
    setBusy(true)
    try {
      await switchToPolygon()
      setChain(await evmChainId())
      refreshBalances()
    }
    catch (e) { setConnectMsg(toPayError(e).kind === 'cancelled' ? 'You need Polygon selected to pay with USDT.' : toPayError(e).message) }
    setBusy(false)
  }

  async function approve() {
    if (!pocket || !units) return
    setReview(false)
    setPhase({ k: 'waiting' })
    try {
      let hash: string
      if (asset === 'NIM') hash = await payNim({ recipient: normalizeNimAddress(addr), luna: units, data: nimData })
      else hash = await payUsdt({ from: s.wallet.evmAddress!, to: addr, units })
      const entryId = uid()
      setState((st) => ({
        ...st,
        entries: [...st.entries, {
          id: entryId, ts: Date.now(), pocketId: pocket.id, asset, delta: (-units).toString(), kind: 'pay', note: note.trim() || undefined,
          pay: { recipient: asset === 'NIM' ? normalizeNimAddress(addr) : checksumEvm(addr), txHash: hash, status: 'submitted', network: asset === 'NIM' ? nimNetwork() : 'polygon' },
        }],
      }))
      setPhase({ k: 'done', hash, entryId })
      if (asset === 'USDT') trackUsdt(entryId, hash as `0x${string}`)
      else setTimeout(() => refreshBalances(), 4000)
    }
    catch (e) {
      const err = toPayError(e)
      if (asset === 'USDT') setChain(await evmChainId())
      if (err.kind === 'cancelled') setPhase({ k: 'cancelled' })
      else if (err.kind === 'unknown-outcome') setPhase({ k: 'unknown', message: err.message })
      else setPhase({ k: 'failed', message: err.message, detail: err.detail })
    }
  }

  if (!pockets.length) {
    return <main><TopBar title="Pay" onBack={() => go({ name: 'home' })} /><div className="pad"><Notice tone="calm" title="Create a pocket first" action={<button className="btn btn-small btn-quiet" onClick={() => go({ name: 'edit' })}>New pocket</button>} /></div></main>
  }

  if (phase.k !== 'form') {
    return <PayResult phase={phase} asset={asset} units={units ?? 0n} pocketId={pocket!.id} recipient={addr} go={go}
      onRetry={() => setPhase({ k: 'form' })} onRecordAnyway={() => {
        addEntries([{ pocketId: pocket!.id, asset, delta: (-(units ?? 0n)).toString(), kind: 'pay', note: note.trim() || 'Recorded manually', pay: { recipient: addr, txHash: '', status: 'submitted' } }])
        toast('Recorded. Check your Nimiq Pay history to confirm it.')
        go({ name: 'pocket', id: pocket!.id })
      }} />
  }

  return (
    <main className="pay">
      <TopBar title="Pay from a pocket" onBack={() => go(pocketId ? { name: 'pocket', id: pocketId } : { name: 'home' })} />
      <div className="pad form">
        <div className="pay-hero">
          <AssetToggle value={asset} onChange={(a) => { setAsset(a); setAmount('') }} label="Pay with" />
          <AmountField id="pay-amt" label="Amount" value={amount} onChange={setAmount} asset={asset} invalid={(!!amount && units === null) || over || overWallet}
            hint={amount && units === null ? 'Enter a valid amount.' : pocket ? <>{pocket.name} has {formatAmount(left, asset)} {asset}{units && units > 0n && !over ? `, ${formatAmount(left - units, asset)} after this` : ''}</> : undefined} />
        </div>
        <div className="field">
          <span className="field-label">From pocket</span>
          <PocketPicker pockets={pockets} value={from} onChange={setFrom} renderMeta={(p) => `${formatAmount(pocketBalance(s, p.id, asset), asset)} ${asset} left`} />
        </div>
        {over && pocket && (
          <Notice tone="calm" title={`${pocket.name} doesn't have enough`} action={<button className="btn btn-small btn-quiet" onClick={() => setMoveOpen(true)}>Move {formatAmount(units! - left, asset)} {asset} in</button>}>
            It has {formatAmount(left, asset)} {asset}. Move the difference from another pocket, pick another pocket, or lower the amount.
          </Notice>
        )}
        {overWallet && !over && (
          <Notice tone="warn" title="Your wallet doesn't hold that much">It has {formatAmount(inWallet!, asset)} {asset}. Sync your pockets from the home screen.</Notice>
        )}
        <div className={`field ${addr && !addrOk ? 'invalid' : ''}`}>
          <label htmlFor="pay-to">To</label>
          <div className="addr-input">
            <textarea id="pay-to" className="mono" rows={2} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={recipient}
              placeholder={asset === 'NIM' ? 'NQ.. address or nimiq: link' : '0x.. Polygon address'} onChange={(e) => onRecipient(e.target.value.replace(/\n/g, ''))} />
            <button className="btn btn-small btn-line" onClick={pasteRecipient}>Paste</button>
          </div>
          {addr && !addrOk && (
            <div className="field-hint err">
              {wrongType
                ? <>That looks like a {asset === 'NIM' ? 'Polygon (USDT)' : 'Nimiq (NIM)'} address. <button className="link-btn" onClick={() => setAsset(asset === 'NIM' ? 'USDT' : 'NIM')}>Pay with {asset === 'NIM' ? 'USDT' : 'NIM'} instead</button></>
                : asset === 'NIM' ? 'Not a valid Nimiq address. Check every character.' : 'Not a valid Polygon address.'}
            </div>
          )}
          {ownAddress && <div className="field-hint err">That's your own address. Use Move to shift money between pockets instead.</div>}
        </div>
        <div className="field">
          <label htmlFor="pay-note">Note (optional)</label>
          <input id="pay-note" maxLength={60} value={note} placeholder="e.g. Groceries at Pak Budi" onChange={(e) => setNote(e.target.value)} />
          {asset === 'NIM' && (
            <label className="check-line">
              <input type="checkbox" checked={onChainNote} onChange={(e) => setOnChainNote(e.target.checked)} />
              <span>Attach "Pockets: {pocket?.name}" and the note to the NIM transaction. This text is public on-chain.</span>
            </label>
          )}
        </div>
        <p className="fine">{asset === 'NIM' ? `Nimiq ${nimNetwork() === 'testnet' ? 'testnet' : 'mainnet'}. Nimiq Pay sets the fee, usually zero.` : 'USDT on Polygon. The network fee is paid in POL from your wallet.'}</p>
        {lowGas && <Notice tone="warn" title="You have no POL for the network fee">USDT payments on Polygon need a little POL. Add some to your wallet in Nimiq Pay first.</Notice>}
        {connectMsg && <Notice tone="calm">{connectMsg}</Notice>}
      </div>
      <div className="dock">
        {live.host === 'browser' ? (
          <button className="btn btn-snow btn-block" disabled>Open in Nimiq Pay to pay</button>
        ) : !linked ? (
          <button className="btn btn-snow btn-block" disabled={busy} onClick={connect}>Connect {asset} wallet to continue</button>
        ) : (
          <button className="btn btn-snow btn-block" disabled={!ready} onClick={async () => { if (asset === 'USDT') setChain(await evmChainId()); setReview(true) }}>
            {ready ? `Review ${formatAmount(units!, asset)} ${asset} payment` : 'Fill in who and how much'}
          </button>
        )}
      </div>

      <Sheet open={review} onClose={() => setReview(false)} title="Check before you pay" paper>
        {pocket && units && (
          <>
            <div className="ticket">
              <div className="ticket-top">
                <span className="ticket-from"><span className={`ticket-swatch m-${pocket.color}`} aria-hidden="true" />from {pocket.name}</span>
                <p className="display ticket-amt">{formatAmount(units, asset)}<small>{asset}</small></p>
              </div>
              <span className="perf" aria-hidden="true" />
              <dl className="ticket-rows">
                <div><dt>To</dt><dd className="mono">{asset === 'NIM' ? normalizeNimAddress(addr) : addr}</dd></div>
                <div><dt>{pocket.name} after</dt><dd>{formatAmount(left, asset)} → <b>{formatAmount(left - units, asset)} {asset}</b></dd></div>
                <div><dt>Network</dt><dd>{asset === 'NIM' ? `Nimiq ${nimNetwork()}` : 'Polygon'}</dd></div>
                <div><dt>Fee</dt><dd>{asset === 'NIM' ? 'Set by Nimiq Pay, usually 0' : `Paid in POL (you have ${live.pol !== null ? formatPol(live.pol) : 'unknown'})`}</dd></div>
                {nimData && <div><dt>On-chain text</dt><dd>"{nimData}"</dd></div>}
                {note.trim() && !nimData && <div><dt>Note</dt><dd>{note.trim()} (this device only)</dd></div>}
              </dl>
            </div>
            <p className="fine">Nimiq Pay asks you to approve next. The money goes straight from your wallet to the recipient, then Pockets takes it out of {pocket.name}. Cancel, and nothing is sent or deducted.</p>
            {asset === 'USDT' && live.chainId !== POLYGON_CHAIN_ID ? (
              <button className="btn btn-ink btn-block" disabled={busy} onClick={doSwitch}>Switch Nimiq Pay to Polygon</button>
            ) : (
              <button className="btn btn-foil btn-block" onClick={approve}><img src="/nimiq-hexagon-mono.svg" alt="" width={16} height={14} className="btn-hex" />Approve in Nimiq Pay</button>
            )}
            {connectMsg && <p className="field-hint err">{connectMsg}</p>}
          </>
        )}
      </Sheet>
      {pocket && <MoveSheet key={`${pocket.id}-${asset}-${moveOpen}`} open={moveOpen} onClose={() => setMoveOpen(false)} toId={pocket.id} asset={asset} suggest={units && over ? units - left : undefined} />}
    </main>
  )
}

function PayResult({ phase, asset, units, pocketId, recipient, go, onRetry, onRecordAnyway }: {
  phase: Exclude<Phase, { k: 'form' }>, asset: Asset, units: bigint, pocketId: string, recipient: string, go: Go, onRetry: () => void, onRecordAnyway: () => void
}) {
  const s = useStore((x) => x)
  const pocket = s.pockets.find((p) => p.id === pocketId)!
  const left = pocketBalance(s, pocketId, asset)
  const entry = phase.k === 'done' ? s.entries.find((e) => e.id === phase.entryId) : undefined
  const status = entry?.pay?.status

  const env = (stamp: 'check' | 'close' | 'alert' | 'clock', tone: string, waiting = false) => (
    <div className={`result-env ${waiting ? 'waiting' : ''}`} aria-hidden="true">
      <EnvelopeFace pocket={pocket} className="env-mini"><span className="lip"><span className="lip-name"><Icon name={pocket.icon} size={15} />{pocket.name}</span></span></EnvelopeFace>
      {!waiting && <span className={`stamp stamp-${tone}`}><Icon name={stamp} size={24} stroke={2.6} /></span>}
    </div>
  )

  if (phase.k === 'waiting') {
    return (
      <main className="result">
        {env('clock', 'calm', true)}
        <h1 className="display h-xl">Approve in Nimiq Pay</h1>
        <p className="muted">Paying {formatAmount(units, asset)} {asset} to {shortAddress(recipient)} from {pocket.name}. Confirm or cancel in the Nimiq Pay dialog.</p>
      </main>
    )
  }
  if (phase.k === 'done') {
    const failed = status === 'failed'
    return (
      <main className="result">
        {env(failed ? 'alert' : 'check', failed ? 'bad' : 'good')}
        <h1 className="display h-xl">{failed ? 'Payment failed on Polygon' : status === 'confirmed' ? 'Paid and confirmed' : 'Payment sent'}</h1>
        <p className="display result-amount">{formatAmount(units, asset)}<small>{asset}</small></p>
        <p className="muted">
          {failed
            ? `The network rejected it, so nothing left your wallet and ${pocket.name} was not charged.`
            : `To ${shortAddress(recipient)}. ${pocket.name} now has ${formatAmount(left, asset)} ${asset} left.`}
        </p>
        {!failed && asset === 'USDT' && status === 'submitted' && <p className="pill pill-submitted">Waiting for Polygon to confirm</p>}
        {!failed && asset === 'NIM' && <p className="fine">Sent to the Nimiq network. It usually lands within a minute.</p>}
        <a className="link-btn" href={explorerUrl(asset, phase.hash)} target="_blank" rel="noreferrer">View transaction <Icon name="external" size={15} /></a>
        <div className="result-actions">
          <button className="btn btn-snow btn-block" onClick={() => go({ name: 'pocket', id: pocketId })}>Back to {pocket.name}</button>
          <button className="btn btn-line btn-block" onClick={() => go({ name: 'home' })}>All pockets</button>
        </div>
      </main>
    )
  }
  if (phase.k === 'cancelled') {
    return (
      <main className="result">
        {env('close', 'calm')}
        <h1 className="display h-xl">Payment cancelled</h1>
        <p className="muted">Nothing was sent. {pocket.name} still has {formatAmount(left, asset)} {asset}.</p>
        <div className="result-actions">
          <button className="btn btn-snow btn-block" onClick={onRetry}>Try again</button>
          <button className="btn btn-line btn-block" onClick={() => go({ name: 'pocket', id: pocketId })}>Back to {pocket.name}</button>
        </div>
      </main>
    )
  }
  if (phase.k === 'unknown') {
    return (
      <main className="result">
        {env('clock', 'warn')}
        <h1 className="display h-xl">Not sure it went through</h1>
        <p className="muted">{phase.message} {pocket.name} was not charged yet.</p>
        <div className="result-actions">
          <button className="btn btn-snow btn-block" onClick={onRetry}>I checked, it didn't go through</button>
          <button className="btn btn-line btn-block" onClick={onRecordAnyway}>It went through, take it from {pocket.name}</button>
        </div>
      </main>
    )
  }
  return (
    <main className="result">
      {env('alert', 'bad')}
      <h1 className="display h-xl">Payment didn't go through</h1>
      <p className="muted">{phase.message} Nothing was taken from {pocket.name}.</p>
      {phase.detail && <details className="fine"><summary>Details</summary><code>{phase.detail}</code></details>}
      <div className="result-actions">
        <button className="btn btn-snow btn-block" onClick={onRetry}>Edit and try again</button>
        <button className="btn btn-line btn-block" onClick={() => go({ name: 'pocket', id: pocketId })}>Back to {pocket.name}</button>
      </div>
    </main>
  )
}
