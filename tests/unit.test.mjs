// Unit tests for auto-split and backup logic: `npm test` (no browser needed).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitByRule, ruleTotal, ruleValid } from '../src/lib/split.ts'
import { observe, offerable } from '../src/lib/arrival.ts'
import { makeBackup, encodeCode, readBackup, parseBackup, applyBackup, summarize, backupJson, BACKUP_VERSION, QR_MAX } from '../src/lib/backup.ts'

const R = [{ id: 'rent', share: 40 }, { id: 'food', share: 25 }, { id: 'save', share: 20 }, { id: 'fun', share: 15 }]

test('splitByRule: 40/25/20/15 of 1,000 NIM', () => {
  const plan = splitByRule(100_000_000n, R)
  assert.deepEqual(plan.map((r) => r.units), [40_000_000n, 25_000_000n, 20_000_000n, 15_000_000n])
})
test('splitByRule: last pocket absorbs rounding at 100%', () => {
  const plan = splitByRule(7n, [{ id: 'a', share: 33 }, { id: 'b', share: 33 }, { id: 'c', share: 34 }])
  assert.equal(plan.reduce((a, r) => a + r.units, 0n), 7n)
})
test('splitByRule: under 100% leaves the rest unassigned, invalid rules give nothing', () => {
  const plan = splitByRule(1000n, [{ id: 'a', share: 50 }, { id: 'b', share: 0 }])
  assert.deepEqual(plan, [{ id: 'a', units: 500n }])
  assert.deepEqual(splitByRule(1000n, [{ id: 'a', share: 80 }, { id: 'b', share: 30 }]), [])
  assert.deepEqual(splitByRule(1000n, [{ id: 'a', share: 0 }]), [])
  assert.equal(ruleTotal(R), 100); assert.equal(ruleValid(R), true); assert.equal(ruleValid([{ id: 'a', share: 0 }]), false)
})

test('observe: first run only records the balance', () => {
  const o = observe(undefined, 0n, 500n, 'NQ1', true)
  assert.equal(o.pending, 0n); assert.equal(o.seen.bal, '500')
})
test('observe: a different wallet is treated as a first run', () => {
  const o = observe({ bal: '100', who: 'NQ1' }, 0n, 900n, 'NQ2', true)
  assert.equal(o.pending, 0n)
})
test('observe: balance going up is pending, accumulates, and is ignored when auto-split is off', () => {
  let o = observe({ bal: '100', who: 'w' }, 0n, 600n, 'w', true)
  assert.equal(o.pending, 500n); assert.equal(o.arrivedNow, 500n)
  o = observe(o.seen, o.pending, 700n, 'w', true)
  assert.equal(o.pending, 600n)
  const off = observe({ bal: '100', who: 'w' }, 0n, 600n, 'w', false)
  assert.equal(off.pending, 0n); assert.equal(off.seen.bal, '600')
})
test('observe: balance going down shrinks pending, never below zero', () => {
  assert.equal(observe({ bal: '600', who: 'w' }, 500n, 400n, 'w', true).pending, 300n)
  assert.equal(observe({ bal: '600', who: 'w' }, 100n, 0n, 'w', true).pending, 0n)
})
test('offerable: never more than is unassigned', () => {
  assert.equal(offerable(500n, 300n), 300n)
  assert.equal(offerable(500n, 900n), 500n)
  assert.equal(offerable(500n, -10n), 0n)
  assert.equal(offerable(500n, null), 0n)
})

const state = {
  version: 1, onboarded: true, viewAsset: 'USDT', autoSplit: false,
  wallet: { nimAddresses: ['NQ18 U9LH 1SEH 7NRX 6G2V A6F2 B4B4 T55M XQ1N'], evmAddress: '0x1111111111111111111111111111111111111111' },
  seen: { NIM: { bal: '1', who: 'x' } }, arrived: { NIM: '5' },
  pockets: [
    { id: 'p1', name: 'Rent', color: 'ocean', icon: 'home', share: 60, archived: false, createdAt: 1, secretKey: 'should-not-leak' },
    { id: 'p2', name: 'Food', color: 'carrot', icon: 'food', share: 40, archived: false, createdAt: 2, target: { asset: 'NIM', amount: '100000' } },
    { id: 'p3', name: 'Old', color: 'red', icon: 'gift', share: 0, archived: true, createdAt: 3 },
  ],
  entries: [
    { id: 'e1', ts: 10, pocketId: 'p1', asset: 'NIM', delta: '600000', kind: 'in' },
    { id: 'e2', ts: 11, pocketId: 'p2', asset: 'NIM', delta: '400000', kind: 'in' },
    { id: 'e3', ts: 12, pocketId: 'p2', asset: 'NIM', delta: '-50000', kind: 'pay', pay: { recipient: 'NQ51', txHash: 'ab', status: 'confirmed' } },
    { id: 'e4', ts: 13, pocketId: 'p1', asset: 'USDT', delta: '-1000000', kind: 'pay', pay: { recipient: '0x2', txHash: '0xcd', status: 'failed' } },
  ],
}

test('makeBackup: versioned, whitelisted, no wallet or device-only data', () => {
  const b = makeBackup(state, Date.UTC(2026, 11, 11))
  assert.equal(b.format, 'pockets-backup'); assert.equal(b.version, BACKUP_VERSION); assert.equal(b.exportedAt, '2026-12-11T00:00:00.000Z')
  const json = backupJson(b)
  for (const leak of ['secretKey', 'should-not-leak', 'NQ18', '0x1111', 'nimAddresses', 'evmAddress', 'seen', 'arrived']) assert.ok(!json.includes(leak), `leaked ${leak}`)
  assert.equal(b.data.pockets.length, 3); assert.equal(b.data.entries.length, 4)
  assert.deepEqual(b.data.settings, { autoSplit: false, viewAsset: 'USDT' })
})

test('code round-trip (compressed) and file JSON both restore', async () => {
  const b = makeBackup(state, 0)
  const code = await encodeCode(b)
  assert.match(code, /^PKT1\.z\.[A-Za-z0-9_-]+$/)
  assert.ok(code.length < QR_MAX, 'small backup fits a QR')
  const r1 = await readBackup(code)
  assert.ok(r1.ok); assert.deepEqual(r1.backup.data, b.data)
  const r2 = await readBackup(`  ${backupJson(b)}\n`)
  assert.ok(r2.ok); assert.deepEqual(r2.backup.data, b.data)
  const spaced = code.replace(/(.{40})/g, '$1\n')
  assert.ok((await readBackup(spaced)).ok, 'line breaks in a pasted code are ignored')
})

test('readBackup rejects junk, damaged codes, newer versions and bad schema', async () => {
  const b = makeBackup(state, 0)
  assert.equal((await readBackup('')).ok, false)
  assert.equal((await readBackup('hello')).ok, false)
  const code = await encodeCode(b)
  assert.match((await readBackup(code.slice(0, -12))).error, /damaged/)
  assert.match((await readBackup(code.replace('PKT1', 'PKT2'))).error, /newer version/)
  assert.match(parseBackup({ ...b, version: 2 }).error, /newer version/)
  assert.equal(parseBackup({ ...b, format: 'other' }).ok, false)
  assert.match(parseBackup({ ...b, data: { ...b.data, pockets: [{ ...b.data.pockets[0], color: 'pink' }] } }).error, /Pocket 1/)
  assert.match(parseBackup({ ...b, data: { ...b.data, entries: [{ ...b.data.entries[0], pocketId: 'nope' }] } }).error, /History entry 1/)
  assert.match(parseBackup({ ...b, data: { ...b.data, entries: [{ ...b.data.entries[0], delta: '1.5' }] } }).error, /History entry 1/)
  assert.match(parseBackup({ ...b, data: { ...b.data, pockets: [b.data.pockets[0], b.data.pockets[0]] } }).error, /same ID/)
})

test('applyBackup keeps this device wallet, resets arrival tracking; summarize counts balances', () => {
  const b = makeBackup(state, 0)
  const here = { version: 1, onboarded: false, pockets: [], entries: [], viewAsset: 'NIM', wallet: { nimAddresses: ['NQ99'] }, seen: { NIM: { bal: '9', who: 'NQ99' } }, arrived: { NIM: '3' } }
  const next = applyBackup(here, b)
  assert.equal(next.onboarded, true); assert.deepEqual(next.wallet, { nimAddresses: ['NQ99'] })
  assert.deepEqual(next.seen, {}); assert.deepEqual(next.arrived, {}); assert.equal(next.autoSplit, false); assert.equal(next.viewAsset, 'USDT')
  const sum = summarize(b)
  assert.equal(sum.open.length, 2); assert.equal(sum.archived, 1); assert.equal(sum.entries, 4); assert.equal(sum.rule, 100)
  assert.equal(sum.open.find((x) => x.pocket.id === 'p2').NIM, 350000n)
  assert.equal(sum.open.find((x) => x.pocket.id === 'p1').USDT, 0n, 'failed payments do not count')
})
