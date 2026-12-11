import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Asset } from './lib/amount'
import { getState, useStore } from './lib/store'
import { detectHost, getLive, refreshBalances } from './lib/useWallet'
import { Onboarding } from './screens/Onboarding'
import { Home } from './screens/Home'
import { PocketDetail } from './screens/PocketDetail'
import { PocketEdit } from './screens/PocketEdit'
import { MoneyIn } from './screens/MoneyIn'
import { Pay, trackUsdt } from './screens/Pay'
import { Wallet } from './screens/Wallet'

export type Route =
  | { name: 'home' }
  | { name: 'pocket', id: string }
  | { name: 'edit', id?: string }
  | { name: 'in', pocketId?: string, asset?: Asset, mode?: 'rule' | 'one' | 'custom' }
  | { name: 'pay', pocketId?: string, asset?: Asset }
  | { name: 'wallet' }
export type Go = (r: Route) => void

// ---- tiny toast ----
let toastMsg: { id: number, text: string } | null = null
const toastListeners = new Set<() => void>()
export function toast(text: string) {
  toastMsg = { id: Date.now(), text }
  toastListeners.forEach((l) => l())
  const id = toastMsg.id
  setTimeout(() => { if (toastMsg?.id === id) { toastMsg = null; toastListeners.forEach((l) => l()) } }, 3200)
}
function Toast() {
  const t = useSyncExternalStore((l) => { toastListeners.add(l); return () => toastListeners.delete(l) }, () => toastMsg)
  return <div className="toast-wrap" aria-live="polite">{t && <div key={t.id} className="toast">{t.text}</div>}</div>
}

export default function App() {
  const onboarded = useStore((s) => s.onboarded)
  const [route, setRoute] = useState<Route>({ name: 'home' })

  useEffect(() => {
    detectHost()
    // Resume confirmation tracking for USDT payments submitted before a reload.
    for (const e of getState().entries) {
      if (e.kind === 'pay' && e.asset === 'USDT' && e.pay?.status === 'submitted' && e.pay.txHash) trackUsdt(e.id, e.pay.txHash as `0x${string}`)
    }
    // Coming back to Pockets re-reads balances, so money that arrived meanwhile is offered for splitting.
    const onVisible = () => { if (document.visibilityState === 'visible' && getLive().host === 'nimiq-pay' && !getLive().loading) refreshBalances() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  const go: Go = (r) => {
    setRoute(r)
    window.scrollTo({ top: 0 })
  }

  let screen
  if (!onboarded) screen = <Onboarding />
  else switch (route.name) {
    case 'home': screen = <Home go={go} />; break
    case 'pocket': screen = <PocketDetail key={route.id} id={route.id} go={go} />; break
    case 'edit': screen = <PocketEdit key={route.id ?? 'new'} id={route.id} go={go} />; break
    case 'in': screen = <MoneyIn go={go} pocketId={route.pocketId} initialAsset={route.asset} initialMode={route.mode} />; break
    case 'pay': screen = <Pay go={go} pocketId={route.pocketId} initialAsset={route.asset} />; break
    case 'wallet': screen = <Wallet go={go} />; break
  }
  return <div className="app">{screen}<Toast /></div>
}
