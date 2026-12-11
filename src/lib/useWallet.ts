import { useSyncExternalStore } from 'react'
import { connectEvm, connectNim, evmBalances, evmChainId, getNimiq, hasEthereum, nimBalance, nimNetwork, nimStatus, toPayError } from './wallet'
import { getState, observeBalance, setWallet } from './store'

export interface LiveWallet {
  host: 'checking' | 'nimiq-pay' | 'browser'
  network: 'mainnet' | 'testnet'
  consensus: boolean | null
  nim: bigint | null
  usdt: bigint | null
  pol: bigint | null
  chainId: string | null
  loading: boolean
  error: string | null
}

let live: LiveWallet = { host: 'checking', network: 'mainnet', consensus: null, nim: null, usdt: null, pol: null, chainId: null, loading: false, error: null }
const listeners = new Set<() => void>()
function set(patch: Partial<LiveWallet>) {
  live = { ...live, ...patch }
  listeners.forEach((l) => l())
}

export function useLiveWallet(): LiveWallet {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => live)
}
export function getLive() { return live }

/** Detects Nimiq Pay without prompting. Read-only calls only, so no approval dialog opens on load. */
export async function detectHost() {
  window.ethereum?.on?.('chainChanged', (id: string) => set({ chainId: String(id).toLowerCase() }))
  try {
    await getNimiq(window.nimiqPay || window.nimiq ? 6000 : 2500)
    set({ host: 'nimiq-pay', network: nimNetwork() })
    await refreshBalances()
  }
  catch {
    set({ host: hasEthereum() ? 'nimiq-pay' : 'browser' })
  }
}

export async function refreshBalances() {
  const w = getState().wallet
  set({ loading: true, error: null })
  const jobs: Promise<void>[] = []
  if (live.host === 'nimiq-pay') {
    jobs.push(nimStatus().then(({ consensus }) => set({ consensus })).catch(() => {}))
    if (w.nimAddresses.length) {
      jobs.push(nimBalance(w.nimAddresses).then((nim) => { set({ nim }); if (nim !== null) observeBalance('NIM', nim) }).catch(() => set({ error: 'Could not read your NIM balance right now.' })))
    }
  }
  if (w.evmAddress) {
    jobs.push(evmBalances(w.evmAddress).then(({ usdt, pol }) => { set({ usdt, pol }); observeBalance('USDT', usdt) }).catch(() => set({ error: 'Could not read your USDT balance right now.' })))
    if (hasEthereum()) jobs.push(evmChainId().then((chainId) => set({ chainId })))
  }
  await Promise.all(jobs)
  set({ loading: false })
}

export async function linkNim(): Promise<{ ok: boolean, message?: string }> {
  try {
    const accounts = await connectNim()
    setWallet({ nimAddresses: accounts })
    await refreshBalances()
    return { ok: true }
  }
  catch (e) {
    const err = toPayError(e)
    return { ok: false, message: err.kind === 'cancelled' ? 'No problem. You can connect any time.' : err.message }
  }
}

export async function linkEvm(): Promise<{ ok: boolean, message?: string }> {
  try {
    const address = await connectEvm()
    setWallet({ evmAddress: address })
    await refreshBalances()
    return { ok: true }
  }
  catch (e) {
    const err = toPayError(e)
    return { ok: false, message: err.kind === 'cancelled' ? 'No problem. You can connect any time.' : err.message }
  }
}

export function setChain(chainId: string | null) { set({ chainId }) }
