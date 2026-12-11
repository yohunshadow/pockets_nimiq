import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Icon } from './Icon'
import { Choice, Notice, Sheet } from './ui'
import { formatAmount } from '../lib/amount'
import { applyBackup, backupFileName, backupJson, encodeCode, makeBackup, QR_MAX, readBackup, summarize, type Backup } from '../lib/backup'
import { getState, replaceState } from '../lib/store'
import { refreshBalances } from '../lib/useWallet'
import { trackUsdt } from '../screens/Pay'
import { toast } from '../App'

type Tab = 'export' | 'import'

/** Back up and restore Pockets data on this device. No server: a file, a QR code or a code to paste. Mount it when opening so it starts fresh. */
export function BackupSheet({ open, onClose, initialTab = 'export', allowExport = true }: { open: boolean, onClose: () => void, initialTab?: Tab, allowExport?: boolean }) {
  const [tab, setTab] = useState<Tab>(initialTab)
  return (
    <Sheet open={open} onClose={onClose} title={allowExport ? 'Backup & restore' : 'Restore a backup'}>
      {allowExport && <Choice label="Backup or restore" value={tab} onChange={setTab} options={[{ v: 'export', label: 'Back up' }, { v: 'import', label: 'Restore' }]} />}
      {tab === 'export' && allowExport ? <ExportPane /> : <ImportPane onDone={onClose} />}
    </Sheet>
  )
}

function ExportPane() {
  const [backup] = useState(() => makeBackup(getState()))
  const [code, setCode] = useState('')
  const [qr, setQr] = useState('')
  useEffect(() => {
    let live = true
    encodeCode(backup).then((c) => {
      if (!live) return
      setCode(c)
      if (c.length <= QR_MAX) QRCode.toDataURL(c, { margin: 1, width: 520, errorCorrectionLevel: 'L', color: { dark: '#1F2348', light: '#F8F8F8' } }).then((u) => live && setQr(u)).catch(() => {})
    })
    return () => { live = false }
  }, [backup])
  const open = backup.data.pockets.filter((p) => !p.archived).length

  return (
    <>
      <p className="muted">Your {open} pocket{open === 1 ? '' : 's'}, split rule, {backup.data.entries.length} history entr{backup.data.entries.length === 1 ? 'y' : 'ies'} and settings. No keys, no secrets and no wallet addresses are included.</p>
      <button className="btn btn-snow btn-block" onClick={() => {
        const blob = new Blob([backupJson(backup)], { type: 'application/json' })
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = backupFileName(backup); a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 2000)
        toast('Backup file saved')
      }}><Icon name="arrow-in" size={19} />Download backup file</button>
      {qr ? (
        <>
          <img className="qr qr-backup" src={qr} alt="QR code with your Pockets backup" />
          <p className="fine center">Scan it with another phone's camera, copy the text, then paste it in Restore.</p>
        </>
      ) : code ? (
        <p className="fine">Too much history for a QR code. Use the file, or copy the code below.</p>
      ) : null}
      <div className="field">
        <label htmlFor="backup-code" className="field-label">Backup code</label>
        <textarea id="backup-code" className="code-box mono" readOnly rows={4} value={code || 'Making your code…'} onFocus={(e) => e.currentTarget.select()} />
      </div>
      <button className="btn btn-line btn-block" disabled={!code} onClick={() => navigator.clipboard?.writeText(code).then(() => toast('Backup code copied'), () => toast('Copy failed, long-press to select'))}>
        <Icon name="copy" size={17} />Copy backup code
      </button>
      <p className="fine">Anyone with this code can see your pocket names and history. Keep it private.</p>
    </>
  )
}

function ImportPane({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<Backup | null>(null)
  const current = getState()

  async function check(input: string) {
    setError(null); setPreview(null)
    const r = await readBackup(input)
    if (r.ok) setPreview(r.backup)
    else setError(r.error)
  }

  if (preview) {
    const sum = summarize(preview)
    const replacing = current.pockets.length > 0 || current.entries.length > 0
    return (
      <>
        <p className="muted">Backup from {sum.exportedAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
        <ul className="plain-list restore-list">
          {sum.open.map(({ pocket: p, NIM, USDT }) => (
            <li key={p.id} className="plain-row">
              <span className={`split-sw m-${p.color}`} aria-hidden="true"><Icon name={p.icon} size={15} /></span>
              <span className="grow"><b>{p.name}</b> <span className="muted small">{p.share}%</span></span>
              <span className="restore-amt">{formatAmount(NIM, 'NIM')} NIM{USDT !== 0n ? <><br />{formatAmount(USDT, 'USDT')} USDT</> : null}</span>
            </li>
          ))}
        </ul>
        <p className="fine">{sum.open.length} open pocket{sum.open.length === 1 ? '' : 's'}{sum.archived ? `, ${sum.archived} archived` : ''} · {sum.entries} history entr{sum.entries === 1 ? 'y' : 'ies'} · rule {sum.rule}% · auto-split {sum.autoSplit ? 'on' : 'off'}</p>
        {replacing && (
          <Notice tone="warn" title="This replaces what's on this device">
            Your {current.pockets.length} pocket{current.pockets.length === 1 ? '' : 's'} and {current.entries.length} history entr{current.entries.length === 1 ? 'y' : 'ies'} here will be overwritten. Your wallet and funds are not affected.
          </Notice>
        )}
        <button className="btn btn-snow btn-block" onClick={() => {
          replaceState(applyBackup(getState(), preview))
          for (const e of preview.data.entries) if (e.kind === 'pay' && e.asset === 'USDT' && e.pay?.status === 'submitted' && e.pay.txHash) trackUsdt(e.id, e.pay.txHash as `0x${string}`)
          refreshBalances()
          onDone()
          toast(`Restored ${sum.open.length} pocket${sum.open.length === 1 ? '' : 's'}`)
        }}>{replacing ? 'Replace with this backup' : 'Restore this backup'}</button>
        <button className="btn btn-line btn-block" onClick={() => setPreview(null)}>Cancel</button>
      </>
    )
  }

  return (
    <>
      <p className="muted">Choose a Pockets backup file, or paste a backup code. You'll see what's inside before anything changes.</p>
      <label className="btn btn-line btn-block file-btn">
        <Icon name="restore" size={18} />Choose backup file
        <input type="file" accept="application/json,.json,.txt" onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          if (f.size > 5_000_000) { setError('That file is too big to be a Pockets backup.'); return }
          await check(await f.text())
        }} />
      </label>
      <div className={`field ${error ? 'invalid' : ''}`}>
        <label htmlFor="restore-code" className="field-label">Or paste a backup code</label>
        <textarea id="restore-code" className="code-box mono" rows={4} placeholder="PKT1.z.…" value={text} onChange={(e) => { setText(e.target.value); setError(null) }} />
        {error && <p className="field-hint err" role="alert">{error}</p>}
      </div>
      <button className="btn btn-snow btn-block" disabled={!text.trim()} onClick={() => check(text)}>Check backup</button>
    </>
  )
}
