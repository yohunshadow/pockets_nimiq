import { chromium } from 'playwright-core'
// Feature test for v1.1: auto-split when money arrives, and backup/restore.
// Runs the built (or live) app in headless Chrome with the provider test double, in a mobile and a desktop viewport.
//   npm run build && npm run preview &   then:   npm run test:features
//   URL=https://pockets-topaz.vercel.app/ OUT=/some/dir npm run test:features
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { OWN, EVM_OWN, mock } from './nimiq-mock.mjs'

const URL = process.env.URL || 'http://localhost:4173/'
const OUT = process.env.OUT || new globalThis.URL('../screenshots/v1.1', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })
const VIEWPORTS = {
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 },
}
const only = process.env.VIEWPORTS ? process.env.VIEWPORTS.split(',') : Object.keys(VIEWPORTS)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const check = async (cond, label) => { if (!cond) { console.log('FAIL', label); process.exitCode = 1 } else console.log('ok  ', label) }

for (const vp of only) {
  console.log(`--- ${vp} ---`)
  const ctx = await browser.newContext(VIEWPORTS[vp])
  await ctx.addInitScript(mock, { OWN, EVM_OWN })
  // Keep the fake wallet balances across reloads, like a real wallet would.
  await ctx.addInitScript(() => {
    const saved = sessionStorage.getItem('__mockBal')
    if (saved) Object.assign(window.__mock, JSON.parse(saved))
    addEventListener('beforeunload', () => sessionStorage.setItem('__mockBal', JSON.stringify({ nimLuna: window.__mock.nimLuna, usdt: window.__mock.usdt })))
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const shot = async (name, opts = {}) => { await page.locator('.toast').waitFor({ state: 'detached', timeout: 6000 }).catch(() => {}); await page.waitForTimeout(450); await (opts.page ?? page).screenshot({ path: `${OUT}/${vp}-${name}.png`, fullPage: !!opts.full }) }
  const click = (t) => page.getByRole('button', { name: t }).first().click()
  const noHScroll = async (label, p = page) => check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no horizontal scroll: ${label}`)
  // Simulates coming back to the app (Nimiq Pay foregrounds the WebView): Pockets re-reads balances.
  const comeBack = async () => { await page.waitForFunction(() => !document.querySelector('.spin')); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(600) }
  const card = page.locator('.arrive')
  const rent = (amt) => page.locator(`.pcard[aria-label^="Rent, ${amt} NIM"]`)

  await page.goto(URL)
  await click('Set up my pockets')
  await click(/Create 4 pockets/)
  await click('Connect'); await click('Connect NIM wallet'); await page.getByText('5,000 NIM').first().waitFor()
  await click('Connect USDT wallet'); await page.getByText('250 USDT').first().waitFor()
  await page.getByLabel('Back').click()
  await page.getByText("5,000 NIM isn't in a pocket yet").first().waitFor()
  await check(await card.count() === 0, 'first run: existing balance is not shown as "arrived"')
  await click('Split it'); await click('Use all'); await click(/Put 5,000 NIM in 4 pockets/)
  await rent('2,000').waitFor()

  // 1. NIM arrives -> card -> split by rule
  await page.evaluate(() => { window.__mock.nimLuna += 100_000_000 })
  await comeBack()
  await card.locator('.arrive-amt', { hasText: '+1,000 ' }).waitFor()
  await check(await card.getByText('NIM arrived').isVisible(), 'card: "+1,000 NIM arrived"')
  await check(await card.getByText('+400').isVisible() && await card.getByText('+250').isVisible() && await card.getByText('+150').isVisible(), 'card previews 40/25/20/15 split')
  await shot('01-arrival-card'); await noHScroll('arrival card')
  await card.getByRole('button', { name: 'Split by my rule' }).click()
  await rent('2,400').waitFor()
  await check(await card.count() === 0, 'one-tap split: card gone, Rent 2,000 -> 2,400')
  await shot('02-after-split')

  // 2. Later
  await page.evaluate(() => { window.__mock.nimLuna += 5_000_000 })
  await comeBack()
  await card.locator('.arrive-amt', { hasText: '+50 ' }).waitFor()
  await card.locator('.arrive-alt').getByRole('button', { name: 'Later' }).click()
  await page.getByText("50 NIM isn't in a pocket yet").first().waitFor()
  await check(await card.count() === 0, 'later: card dismissed, money stays "not in a pocket"')
  await page.reload(); await rent('2,400').waitFor(); await page.waitForTimeout(800)
  await check(await card.count() === 0, 'dismissed card stays dismissed after reload')

  // 3. One pocket
  await page.evaluate(() => { window.__mock.nimLuna += 2_000_000 })
  await comeBack()
  await card.locator('.arrive-amt', { hasText: '+20 ' }).waitFor()
  await check(await card.count() === 1, 'only the new 20 NIM is offered, not the 50 dismissed earlier')
  await card.getByRole('button', { name: 'One pocket' }).click()
  await page.locator('.sheet').getByRole('radio', { name: /Savings/ }).click()
  await shot('03-one-pocket-sheet')
  await page.locator('.sheet').getByRole('button', { name: 'Put 20 NIM in Savings' }).click()
  await page.locator('.pcard[aria-label^="Savings, 1,220 NIM"]').waitFor()
  await check(await card.count() === 0, 'put into one pocket: Savings 1,200 -> 1,220')

  // 4. Balance going down never shows a card
  await page.evaluate(() => { window.__mock.nimLuna -= 1_000_000 })
  await comeBack()
  await check(await card.count() === 0, 'balance down: no card')

  // 5. USDT handled separately -> Custom
  await page.evaluate(() => { window.__mock.usdt += 30_000_000 })
  await comeBack()
  await page.getByText('USDT arrived').first().waitFor()
  await check(await card.count() === 1 && await card.getByText('+30').first().isVisible(), 'USDT: "+30 USDT arrived" card, separate from NIM')
  await shot('04-usdt-arrival')
  await card.getByRole('button', { name: 'Custom' }).click()
  await check(await page.getByRole('radio', { name: 'Custom' }).getAttribute('aria-checked') === 'true' && await page.getByRole('radio', { name: /USDT/ }).first().getAttribute('aria-checked') === 'true', 'custom: Money in opens in Custom mode for USDT')
  await page.getByLabel('Rent amount').fill('30')
  await click(/Put 30 USDT in 1 pocket/)
  await page.getByText('Ready to spend').first().waitFor(); await page.waitForTimeout(300)
  await check(await card.count() === 0, 'custom split used up the arrived USDT')

  // 6. Settings: off, then edit rule, then on
  await click('Wallet')
  await page.getByText('Offer to split new money when it arrives').click()
  await page.getByLabel('Back').click()
  await page.evaluate(() => { window.__mock.nimLuna += 1_000_000 })
  await comeBack()
  await check(await card.count() === 0, 'auto-split off: no card')
  await click('Wallet')
  await page.getByText('Offer to split new money when it arrives').click()
  await click('Edit split rule')
  const sheet = page.locator('.sheet')
  await sheet.getByLabel('Rent percent').fill('50'); await sheet.getByLabel('Food percent').fill('20'); await sheet.getByLabel('Savings percent').fill('20'); await sheet.getByLabel('Fun percent').fill('30')
  await check(await sheet.getByRole('button', { name: 'Save rule' }).isDisabled(), 'rule over 100% cannot be saved')
  await sheet.getByLabel('Fun percent').fill('10')
  await shot('05-edit-rule')
  await sheet.getByRole('button', { name: 'Save rule' }).click()
  await check(await page.getByText('Rent 50%').isVisible() && await page.getByText('Fun 10%').isVisible(), 'rule saved: 50/20/20/10')
  await page.locator('.wallet-card', { hasText: 'Offer to split' }).scrollIntoViewIfNeeded()
  await shot('06-autosplit-settings')
  await page.getByLabel('Back').click()
  await page.evaluate(() => { window.__mock.nimLuna += 10_000_000 })
  await comeBack()
  await card.locator('.arrive-amt', { hasText: '+100 ' }).waitFor()
  await check(await card.getByText('+50').isVisible() && await card.getByText('+10').first().isVisible(), 'new rule used by the card (50/20/20/10 of 100)')
  await card.locator('.arrive-alt').getByRole('button', { name: 'Later' }).click()

  // 7. Backup
  await click('Wallet')
  await click('Backup')
  await page.locator('img.qr-backup').waitFor()
  const code = await page.locator('#backup-code').inputValue()
  await check(/^PKT1\.[zj]\./.test(code), `backup code made (${code.length} chars) with QR`)
  await shot('07-backup')
  const dlP = page.waitForEvent('download')
  await click('Download backup file')
  const dl = await dlP
  const file = path.join(os.tmpdir(), `pockets-${vp}-${Date.now()}.json`)
  await dl.saveAs(file)
  const json = fs.readFileSync(file, 'utf8')
  const parsed = JSON.parse(json)
  await check(parsed.format === 'pockets-backup' && parsed.version === 1 && parsed.data.pockets.length === 4 && /^pockets-backup-\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()), `backup file ${dl.suggestedFilename()} is versioned JSON`)
  await check(!json.includes(OWN.replace(/ /g, '')) && !json.includes(OWN) && !json.includes(EVM_OWN) && !/secret|private|mnemonic|seed/i.test(json), 'backup has no addresses, keys or secrets')

  // 8. Restore: bad code, then file preview, cancel
  await page.locator('.sheet').getByRole('radio', { name: 'Restore' }).click()
  await page.fill('#restore-code', 'hello there')
  await click('Check backup')
  await page.getByText("doesn’t look like a Pockets backup").first().waitFor()
  await shot('08-restore-invalid')
  await page.locator('.file-btn input').setInputFiles(file)
  await page.getByRole('button', { name: 'Replace with this backup' }).waitFor()
  await check(await page.getByText("This replaces what's on this device").isVisible(), 'restore preview warns before overwriting')
  await shot('09-restore-preview')
  await click('Cancel')
  await page.getByLabel('Close').click()

  // 9. Fresh device: restore from the code on the welcome screen
  const ctx2 = await browser.newContext(VIEWPORTS[vp])
  await ctx2.addInitScript(mock, { OWN, EVM_OWN })
  const p2 = await ctx2.newPage()
  p2.on('pageerror', (e) => errors.push(e.message))
  await p2.goto(URL)
  await p2.getByRole('button', { name: 'Restore from a backup' }).click()
  await p2.fill('#restore-code', code)
  await p2.getByRole('button', { name: 'Check backup' }).click()
  await p2.getByRole('button', { name: 'Restore this backup' }).waitFor()
  await check(await p2.locator('.restore-list .plain-row').count() === 4 && await p2.getByText('2,400 NIM').first().isVisible(), 'preview lists 4 pockets with balances')
  await p2.waitForTimeout(400); await p2.screenshot({ path: `${OUT}/${vp}-10-restore-new-device.png` })
  await noHScroll('restore preview', p2)
  await p2.getByRole('button', { name: 'Restore this backup' }).click()
  await p2.locator('.pcard[aria-label^="Rent, 2,400 NIM"]').waitFor()
  await check(await p2.locator('.pcard').count() === 4, 'restored on a new device: 4 pockets, Rent 2,400 NIM')
  await p2.locator('.toast').waitFor({ state: 'detached', timeout: 6000 }).catch(() => {})
  await p2.screenshot({ path: `${OUT}/${vp}-11-restored-home.png` })
  await p2.reload(); await p2.locator('.pcard').first().waitFor()
  await check(await p2.locator('.pcard').count() === 4, 'restored data persists after reload')
  await check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`)
  await ctx2.close(); await ctx.close()
}
await browser.close()
