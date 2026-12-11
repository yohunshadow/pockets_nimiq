import { useSyncExternalStore } from 'react'
import type { Asset } from './amount'
import { observe, type Seen } from './arrival'

export type ColorKey = 'gold' | 'ocean' | 'sky' | 'mint' | 'carrot' | 'red' | 'space'
export type IconKey = 'food' | 'home' | 'savings' | 'fun' | 'bills' | 'travel' | 'health' | 'gift' | 'study' | 'ride'

export interface Pocket {
  id: string
  name: string
  color: ColorKey
  icon: IconKey
  /** Optional monthly budget / goal for one asset. Base units as decimal string. */
  target?: { asset: Asset, amount: string }
  /** Default share (0–100) used by the "split by my rule" money-in flow. */
  share: number
  archived: boolean
  createdAt: number
}

export type EntryKind = 'in' | 'pay' | 'move' | 'outside' | 'release'
export type PayStatus = 'submitted' | 'confirmed' | 'failed'

export interface Entry {
  id: string
  ts: number
  pocketId: string
  asset: Asset
  /** Signed base units as decimal string. Positive = into the pocket, negative = out of it. */
  delta: string
  kind: EntryKind
  note?: string
  /** For moves: the other pocket. */
  otherPocketId?: string
  /** For payments. */
  pay?: { recipient: string, txHash: string, status: PayStatus, network?: string }
  groupId?: string
}

export interface Wallet {
  nimAddresses: string[]
  evmAddress?: `0x${string}`
}

export interface State {
  version: 1
  onboarded: boolean
  pockets: Pocket[]
  entries: Entry[]
  wallet: Wallet
  viewAsset: Asset
  /** Offer to split new money when it arrives. Optional so older saved data still loads (default on). */
  autoSplit?: boolean
  /** Last wallet balance seen per asset, for spotting new money. Device-only, never exported. */
  seen?: Partial<Record<Asset, Seen>>
  /** Newly arrived base units per asset, waiting for the user to split them. Device-only. */
  arrived?: Partial<Record<Asset, string>>
}

export function autoSplitOn(s: State) {
  return s.autoSplit !== false
}

const KEY = 'pockets:v1'

export const initial: State = { version: 1, onboarded: false, pockets: [], entries: [], wallet: { nimAddresses: [] }, viewAsset: 'NIM' }

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return initial
    const parsed = JSON.parse(raw) as State
    if (parsed.version !== 1) return initial
    return { ...initial, ...parsed, wallet: { ...initial.wallet, ...parsed.wallet } }
  }
  catch {
    return initial
  }
}

let state: State = typeof localStorage === 'undefined' ? initial : load()
const listeners = new Set<() => void>()

export function getState() {
  return state
}

export function setState(update: (s: State) => State) {
  state = update(state)
  try { localStorage.setItem(KEY, JSON.stringify(state)) }
  catch { /* storage full or disabled: keep in memory */ }
  listeners.forEach((l) => l())
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => select(state))
}

/** IDs without crypto.randomUUID (not available over plain-HTTP LAN in the WebView). */
export function uid(): string {
  const bytes = new Uint8Array(10)
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

// ---------- derived ----------

/** An entry counts toward a pocket unless it's a payment that failed on-chain. */
export function counts(e: Entry) {
  return !(e.kind === 'pay' && e.pay?.status === 'failed')
}

export function pocketBalance(s: State, pocketId: string, asset: Asset): bigint {
  let total = 0n
  for (const e of s.entries) if (e.pocketId === pocketId && e.asset === asset && counts(e)) total += BigInt(e.delta)
  return total
}

export function allocatedTotal(s: State, asset: Asset): bigint {
  let total = 0n
  for (const p of s.pockets) if (!p.archived) total += pocketBalance(s, p.id, asset)
  return total
}

export function spentThisMonth(s: State, pocketId: string, asset: Asset): bigint {
  const start = new Date()
  start.setDate(1); start.setHours(0, 0, 0, 0)
  let total = 0n
  for (const e of s.entries) {
    if (e.pocketId === pocketId && e.asset === asset && e.ts >= start.getTime() && (e.kind === 'pay' || e.kind === 'outside') && counts(e)) total -= BigInt(e.delta)
  }
  return total
}

// ---------- actions ----------

export function addEntries(entries: Omit<Entry, 'id' | 'ts'>[]) {
  const ts = Date.now()
  const groupId = entries.length > 1 ? uid() : undefined
  setState((s) => {
    // Money put into pockets uses up newly arrived money first.
    const arrived = { ...s.arrived }
    for (const e of entries) {
      if (e.kind !== 'in' || !arrived[e.asset]) continue
      const left = BigInt(arrived[e.asset]!) - BigInt(e.delta)
      if (left > 0n) arrived[e.asset] = left.toString()
      else delete arrived[e.asset]
    }
    return { ...s, arrived, entries: [...s.entries, ...entries.map((e) => ({ ...e, id: uid(), ts, groupId: e.groupId ?? groupId }))] }
  })
}

/** Who the balance belongs to, so a different wallet never counts as "money arrived". */
function walletKey(s: State, asset: Asset) {
  return asset === 'NIM' ? s.wallet.nimAddresses.map((a) => a.replace(/\s/g, '').toUpperCase()).sort().join(',') : (s.wallet.evmAddress ?? '').toLowerCase()
}

/** Called after every balance read. Records arrivals; never moves funds. */
export function observeBalance(asset: Asset, balance: bigint) {
  const s = getState()
  const who = walletKey(s, asset)
  if (!who) return
  const pending = BigInt(s.arrived?.[asset] ?? '0')
  const o = observe(s.seen?.[asset], pending, balance, who, autoSplitOn(s) && s.onboarded)
  if (s.seen?.[asset]?.bal === o.seen.bal && s.seen?.[asset]?.who === who && o.pending === pending) return
  setState((st) => {
    const arrived = { ...st.arrived }
    if (o.pending > 0n) arrived[asset] = o.pending.toString()
    else delete arrived[asset]
    return { ...st, seen: { ...st.seen, [asset]: o.seen }, arrived }
  })
}

/** "Later": stop offering the arrived money. It stays visible as "not in a pocket". */
export function dismissArrival(asset: Asset) {
  setState((s) => {
    const arrived = { ...s.arrived }
    delete arrived[asset]
    return { ...s, arrived }
  })
}

export function setAutoSplit(on: boolean) {
  setState((s) => ({ ...s, autoSplit: on, arrived: on ? s.arrived : {} }))
}

/** Save the split rule (percent per pocket). */
export function saveShares(shares: Record<string, number>) {
  setState((s) => ({ ...s, pockets: s.pockets.map((p) => (shares[p.id] !== undefined ? { ...p, share: shares[p.id] } : p)) }))
}

/** Replace everything with a restored state (see lib/backup.ts). */
export function replaceState(next: State) {
  setState(() => next)
}

export function updatePayStatus(entryId: string, status: PayStatus) {
  setState((s) => ({ ...s, entries: s.entries.map((e) => (e.id === entryId && e.pay ? { ...e, pay: { ...e.pay, status } } : e)) }))
}

export function upsertPocket(p: Pocket) {
  setState((s) => ({ ...s, pockets: s.pockets.some((x) => x.id === p.id) ? s.pockets.map((x) => (x.id === p.id ? p : x)) : [...s.pockets, p] }))
}

/** Archiving releases whatever is left back to "unassigned" (it is still in your wallet). */
export function archivePocket(id: string) {
  const s = getState()
  const releases: Omit<Entry, 'id' | 'ts'>[] = []
  for (const asset of ['NIM', 'USDT'] as Asset[]) {
    const bal = pocketBalance(s, id, asset)
    if (bal !== 0n) releases.push({ pocketId: id, asset, delta: (-bal).toString(), kind: 'release', note: 'Pocket archived, back to unassigned' })
  }
  if (releases.length) addEntries(releases)
  setState((st) => ({ ...st, pockets: st.pockets.map((p) => (p.id === id ? { ...p, archived: true } : p)) }))
}

export function restorePocket(id: string) {
  setState((s) => ({ ...s, pockets: s.pockets.map((p) => (p.id === id ? { ...p, archived: false } : p)) }))
}

export function setWallet(w: Partial<Wallet>) {
  setState((s) => ({ ...s, wallet: { ...s.wallet, ...w } }))
}

export function setViewAsset(a: Asset) {
  setState((s) => ({ ...s, viewAsset: a }))
}

export function resetAll() {
  setState(() => initial)
}

export const STARTERS: { name: string, icon: IconKey, color: ColorKey, share: number }[] = [
  { name: 'Rent', icon: 'home', color: 'ocean', share: 40 },
  { name: 'Food', icon: 'food', color: 'carrot', share: 25 },
  { name: 'Savings', icon: 'savings', color: 'gold', share: 20 },
  { name: 'Fun', icon: 'fun', color: 'mint', share: 15 },
  { name: 'Bills', icon: 'bills', color: 'sky', share: 0 },
  { name: 'Transport', icon: 'ride', color: 'red', share: 0 },
]

export function createStarterPockets(picks: { name: string, icon: IconKey, color: ColorKey, share: number }[]) {
  const now = Date.now()
  setState((s) => ({
    ...s,
    onboarded: true,
    pockets: [...s.pockets, ...picks.map((p, i) => ({ id: uid(), name: p.name, icon: p.icon, color: p.color, share: p.share, archived: false, createdAt: now + i }))],
  }))
}
