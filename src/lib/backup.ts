/**
 * Backup and restore without a backend. A backup holds only Pockets' own data from this device:
 * pockets, the split rule (each pocket's share), history and settings. Never keys, never secrets,
 * and not even wallet addresses: you reconnect your wallet on the new device.
 */
import type { Asset } from './amount'
import type { ColorKey, Entry, EntryKind, IconKey, PayStatus, Pocket, State } from './store'

export const BACKUP_FORMAT = 'pockets-backup'
export const BACKUP_VERSION = 1
/** Compact code prefix. "z" = deflate-raw compressed, "j" = plain JSON (no CompressionStream). */
export const CODE_PREFIX = 'PKT1'
/** Codes up to this length also get a QR code (dense QRs above this scan badly on phones). */
export const QR_MAX = 1200
const MAX_INPUT = 5_000_000

export interface BackupData {
  pockets: Pocket[]
  entries: Entry[]
  settings: { autoSplit: boolean, viewAsset: Asset }
}
export interface Backup {
  format: typeof BACKUP_FORMAT
  version: number
  app: 'Pockets'
  exportedAt: string
  data: BackupData
}
export type ParseResult = { ok: true, backup: Backup } | { ok: false, error: string }

const COLORS: ColorKey[] = ['gold', 'ocean', 'sky', 'mint', 'carrot', 'red', 'space']
const ICONS: IconKey[] = ['food', 'home', 'savings', 'fun', 'bills', 'travel', 'health', 'gift', 'study', 'ride']
const KINDS: EntryKind[] = ['in', 'pay', 'move', 'outside', 'release']
const STATUSES: PayStatus[] = ['submitted', 'confirmed', 'failed']
const ASSETS: Asset[] = ['NIM', 'USDT']

export function makeBackup(s: State, now = Date.now()): Backup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: 'Pockets',
    exportedAt: new Date(now).toISOString(),
    // Whitelisted copy: nothing else from State (wallet, seen balances) is included.
    data: { pockets: s.pockets.map(cleanPocket), entries: s.entries.map(cleanEntry), settings: { autoSplit: s.autoSplit !== false, viewAsset: s.viewAsset } },
  }
}

export function backupJson(b: Backup) {
  return JSON.stringify(b, null, 2)
}

export function backupFileName(b: Backup) {
  return `pockets-backup-${b.exportedAt.slice(0, 10)}.json`
}

// ---------- compact code ----------

function toB64url(bytes: Uint8Array) {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function fromB64url(text: string) {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream))
  return new Uint8Array(await res.arrayBuffer())
}

export async function encodeCode(b: Backup): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(b))
  if (typeof CompressionStream !== 'undefined') {
    try { return `${CODE_PREFIX}.z.${toB64url(await pipe(raw, new CompressionStream('deflate-raw')))}` }
    catch { /* fall through to plain */ }
  }
  return `${CODE_PREFIX}.j.${toB64url(raw)}`
}

async function decodeCode(code: string): Promise<unknown> {
  const m = /^PKT(\d+)\.([zj])\.([A-Za-z0-9_-]+)$/.exec(code.replace(/\s+/g, ''))
  if (!m) throw new Error('not a code')
  if (m[1] !== '1') throw new Error('newer code')
  let bytes = fromB64url(m[3])
  if (m[2] === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error('This device can’t unpack compressed codes. Use the backup file instead.')
    bytes = await pipe(bytes, new DecompressionStream('deflate-raw'))
  }
  return JSON.parse(new TextDecoder().decode(bytes))
}

/** Accepts the JSON file's text or a pasted PKT1 code. */
export async function readBackup(text: string): Promise<ParseResult> {
  const t = text.trim()
  if (!t) return { ok: false, error: 'Paste a backup code or choose a backup file.' }
  if (t.length > MAX_INPUT) return { ok: false, error: 'That file is too big to be a Pockets backup.' }
  let parsed: unknown
  try {
    if (t.startsWith('{')) parsed = JSON.parse(t)
    else if (/^PKT\d+\./.test(t)) parsed = await decodeCode(t)
    else return { ok: false, error: 'That doesn’t look like a Pockets backup. Codes start with PKT1.' }
  }
  catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg === 'newer code') return { ok: false, error: 'This code was made by a newer version of Pockets. Update Pockets, then try again.' }
    if (msg.startsWith('This device')) return { ok: false, error: msg }
    return { ok: false, error: 'This backup is damaged or incomplete. Copy the whole code, or choose the file again.' }
  }
  return parseBackup(parsed)
}

// ---------- validation ----------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= max
const isInt = (v: unknown): v is string => typeof v === 'string' && /^-?\d{1,40}$/.test(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function cleanPocket(p: Pocket): Pocket {
  const out: Pocket = { id: p.id, name: p.name, color: p.color, icon: p.icon, share: p.share, archived: p.archived, createdAt: p.createdAt }
  if (p.target) out.target = { asset: p.target.asset, amount: p.target.amount }
  return out
}
function cleanEntry(e: Entry): Entry {
  const out: Entry = { id: e.id, ts: e.ts, pocketId: e.pocketId, asset: e.asset, delta: e.delta, kind: e.kind }
  if (e.note) out.note = e.note
  if (e.otherPocketId) out.otherPocketId = e.otherPocketId
  if (e.groupId) out.groupId = e.groupId
  if (e.pay) out.pay = { recipient: e.pay.recipient, txHash: e.pay.txHash, status: e.pay.status, ...(e.pay.network ? { network: e.pay.network } : {}) }
  return out
}

function checkPocket(v: unknown): Pocket | null {
  if (!isObj(v)) return null
  const { id, name, color, icon, share, archived, createdAt, target } = v
  if (!isStr(id, 64) || !isStr(name, 60) || !COLORS.includes(color as ColorKey) || !ICONS.includes(icon as IconKey)) return null
  if (!isNum(share) || share < 0 || share > 100 || typeof archived !== 'boolean' || !isNum(createdAt)) return null
  const p: Pocket = { id, name, color: color as ColorKey, icon: icon as IconKey, share, archived, createdAt }
  if (target !== undefined) {
    if (!isObj(target) || !ASSETS.includes(target.asset as Asset) || !isInt(target.amount)) return null
    p.target = { asset: target.asset as Asset, amount: target.amount }
  }
  return p
}

function checkEntry(v: unknown, ids: Set<string>): Entry | null {
  if (!isObj(v)) return null
  const { id, ts, pocketId, asset, delta, kind, note, otherPocketId, groupId, pay } = v
  if (!isStr(id, 64) || !isNum(ts) || !isStr(pocketId, 64) || !ids.has(pocketId) || !ASSETS.includes(asset as Asset) || !isInt(delta) || !KINDS.includes(kind as EntryKind)) return null
  const e: Entry = { id, ts, pocketId, asset: asset as Asset, delta, kind: kind as EntryKind }
  if (note !== undefined) { if (typeof note !== 'string' || note.length > 300) return null; e.note = note }
  if (otherPocketId !== undefined) { if (!isStr(otherPocketId, 64)) return null; e.otherPocketId = otherPocketId }
  if (groupId !== undefined) { if (!isStr(groupId, 64)) return null; e.groupId = groupId }
  if (pay !== undefined) {
    if (!isObj(pay) || typeof pay.recipient !== 'string' || pay.recipient.length > 120 || typeof pay.txHash !== 'string' || pay.txHash.length > 200 || !STATUSES.includes(pay.status as PayStatus)) return null
    e.pay = { recipient: pay.recipient, txHash: pay.txHash, status: pay.status as PayStatus }
    if (pay.network !== undefined) { if (!isStr(pay.network, 20)) return null; e.pay.network = pay.network }
  }
  return e
}

export function parseBackup(input: unknown): ParseResult {
  if (!isObj(input) || input.format !== BACKUP_FORMAT) return { ok: false, error: 'That doesn’t look like a Pockets backup.' }
  if (!isNum(input.version) || input.version < 1) return { ok: false, error: 'This backup has no valid version number.' }
  if (input.version > BACKUP_VERSION) return { ok: false, error: `This backup was made by a newer version of Pockets (format v${input.version}). Update Pockets, then try again.` }
  const data = input.data
  if (!isObj(data) || !Array.isArray(data.pockets) || !Array.isArray(data.entries)) return { ok: false, error: 'This backup is missing its pockets or history.' }
  const pockets: Pocket[] = []
  for (const raw of data.pockets) {
    const p = checkPocket(raw)
    if (!p) return { ok: false, error: `Pocket ${pockets.length + 1} in this backup isn’t valid.` }
    pockets.push(p)
  }
  const ids = new Set(pockets.map((p) => p.id))
  if (ids.size !== pockets.length) return { ok: false, error: 'This backup has two pockets with the same ID.' }
  const entries: Entry[] = []
  for (const raw of data.entries) {
    const e = checkEntry(raw, ids)
    if (!e) return { ok: false, error: `History entry ${entries.length + 1} in this backup isn’t valid.` }
    entries.push(e)
  }
  const st = isObj(data.settings) ? data.settings : {}
  const settings = { autoSplit: st.autoSplit !== false, viewAsset: ASSETS.includes(st.viewAsset as Asset) ? st.viewAsset as Asset : 'NIM' as Asset }
  const exportedAt = typeof input.exportedAt === 'string' && !Number.isNaN(Date.parse(input.exportedAt)) ? input.exportedAt : new Date(0).toISOString()
  return { ok: true, backup: { format: BACKUP_FORMAT, version: input.version, app: 'Pockets', exportedAt, data: { pockets, entries, settings } } }
}

/** New state from a backup. Keeps this device's wallet connection; forgets device-only arrival tracking. */
export function applyBackup(current: State, b: Backup): State {
  return {
    version: 1,
    onboarded: true,
    pockets: b.data.pockets,
    entries: b.data.entries,
    wallet: current.wallet,
    viewAsset: b.data.settings.viewAsset,
    autoSplit: b.data.settings.autoSplit,
    seen: {},
    arrived: {},
  }
}

export interface BackupSummary {
  exportedAt: Date
  open: { pocket: Pocket, NIM: bigint, USDT: bigint }[]
  archived: number
  entries: number
  autoSplit: boolean
  rule: number
}

export function summarize(b: Backup): BackupSummary {
  const bal = (id: string, asset: Asset) => b.data.entries.reduce((t, e) => (e.pocketId === id && e.asset === asset && !(e.kind === 'pay' && e.pay?.status === 'failed') ? t + BigInt(e.delta) : t), 0n)
  const open = b.data.pockets.filter((p) => !p.archived)
  return {
    exportedAt: new Date(b.exportedAt),
    open: open.map((p) => ({ pocket: p, NIM: bal(p.id, 'NIM'), USDT: bal(p.id, 'USDT') })),
    archived: b.data.pockets.length - open.length,
    entries: b.data.entries.length,
    autoSplit: b.data.settings.autoSplit,
    rule: open.reduce((a, p) => a + p.share, 0),
  }
}
