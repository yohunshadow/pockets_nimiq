import { useState } from 'react'
import { Icon } from '../components/Icon'
import { STARTERS, createStarterPockets } from '../lib/store'
import { BackupSheet } from '../components/Backup'

export function Onboarding() {
  const [step, setStep] = useState<'hello' | 'pick'>('hello')
  const [picked, setPicked] = useState<Record<string, boolean>>({ Rent: true, Food: true, Savings: true, Fun: true })
  const chosen = STARTERS.filter((s) => picked[s.name])
  const [restoreOpen, setRestoreOpen] = useState(false)

  if (step === 'hello') {
    return (
      <main className="welcome">
        <div className="welcome-head">
          <span className="wordmark"><img src="/pockets-mark.svg" alt="" width={22} height={22} />Pockets</span>
          <span className="by"><img src="/nimiq-hexagon.svg" alt="" width={13} height={12} />for Nimiq Pay</span>
        </div>
        <h1 className="display welcome-title">
          <span className="reveal" style={{ ['--i' as string]: 0 }}>Split your money into pockets.</span>{' '}
          <span className="reveal foil-text" style={{ ['--i' as string]: 1 }}>Pay from the right one.</span>
        </h1>
        <div className="stack-demo" aria-hidden="true">
          <span className="env m-ocean demo d1"><span className="env-flap" /><span className="env-grain" /><span className="env-content"><span className="demo-name"><Icon name="home" size={15} />Rent</span><span className="demo-amt">400<small>left</small></span></span></span>
          <span className="env m-carrot demo d2"><span className="env-flap" /><span className="env-grain" /><span className="env-content"><span className="demo-name"><Icon name="food" size={15} />Food</span><span className="demo-amt">86<small>left</small></span></span></span>
          <span className="env m-gold demo d3"><span className="env-flap" /><span className="env-grain" /><span className="env-content"><span className="demo-name"><Icon name="savings" size={15} />Savings</span><span className="demo-amt">1,200<small>kept</small></span></span></span>
        </div>
        <ol className="steps">
          <li><b>Split</b> each payday</li>
          <li><b>See</b> what's left</li>
          <li><b>Pay</b> in NIM or USDT</li>
        </ol>
        <div className="welcome-foot">
          <button className="btn btn-foil btn-block" onClick={() => setStep('pick')}>Set up my pockets</button>
          <p className="fine center">Your money stays in your Nimiq Pay wallet. Pockets is the plan on top.</p>
          <button className="link-btn muted restore-link" onClick={() => setRestoreOpen(true)}><Icon name="restore" size={16} />Restore from a backup</button>
        </div>
        {restoreOpen && <BackupSheet open onClose={() => setRestoreOpen(false)} initialTab="import" allowExport={false} />}
      </main>
    )
  }

  return (
    <main className="pick">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setStep('hello')} aria-label="Back"><Icon name="back" /></button>
        <span className="grow" />
      </header>
      <div className="pad">
        <h1 className="display h-xl">What is your money for?</h1>
        <p className="muted">Tap to add or remove. Rename and recolor any time.</p>
      </div>
      <div className="pick-list">
        {STARTERS.map((s, i) => (
          <label key={s.name} className={`pick-item ${picked[s.name] ? 'on' : ''}`} style={{ ['--i' as string]: i }}>
            <input type="checkbox" checked={!!picked[s.name]} onChange={(e) => setPicked({ ...picked, [s.name]: e.target.checked })} />
            <span className={`pick-env m-${s.color}`} aria-hidden="true"><span className="env-flap" /><span className="env-grain" /><Icon name={s.icon} size={18} /></span>
            <span className="pick-name">{s.name}</span>
            <span className="pick-state" aria-hidden="true">{picked[s.name] ? <Icon name="check" size={18} stroke={2.4} /> : <Icon name="plus" size={18} />}</span>
          </label>
        ))}
      </div>
      <div className="dock">
        <button className="btn btn-snow btn-block" disabled={!chosen.length} onClick={() => {
          const totalShare = chosen.reduce((a, b) => a + b.share, 0)
          const even = Math.floor(100 / chosen.length)
          createStarterPockets(chosen.map((c, i) => ({ ...c, share: totalShare === 100 ? c.share : i === chosen.length - 1 ? 100 - even * (chosen.length - 1) : even })))
        }}>
          {chosen.length ? `Create ${chosen.length} pocket${chosen.length > 1 ? 's' : ''}` : 'Pick at least one'}
        </button>
      </div>
    </main>
  )
}
