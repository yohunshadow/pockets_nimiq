import { chromium } from 'playwright-core'
// End-to-end test: runs the built app in headless Chrome with a TEST DOUBLE of the Nimiq Pay providers.
// Start `npm run build && npm run preview` first. Writes screenshots to ./screenshots.
import fs from 'node:fs'
const URL = process.env.URL || 'http://localhost:4173/'
const OUT = new globalThis.URL('../screenshots', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })
const OWN = 'NQ18 U9LH 1SEH 7NRX 6G2V A6F2 B4B4 T55M XQ1N'
const SHOP = 'NQ51 KX7C YXMA 54DS FDP3 FM3A LCV5 GRFK HT0R'
const EVM_OWN = '0x1111111111111111111111111111111111111111'
const EVM_SHOP = '0x2222222222222222222222222222222222222222'

const mock = ({ OWN, EVM_OWN }) => {
  // Test double for the providers Nimiq Pay injects. Used only by this e2e harness, never shipped.
  window.__mock = { nimMode: 'ok', evmMode: 'ok', nimLuna: 500000000, chain: '0x89', calls: [] }
  const M = window.__mock
  const err = (type, code, message) => Object.assign(new Error(message), { type, code, message, name: 'NimiqProviderError' })
  window.nimiqPay = { language: 'en', network: 'testnet' }
  const tx = async (p) => {
    M.calls.push(p)
    await new Promise((r) => setTimeout(r, 400))
    if (M.nimMode === 'cancel') throw err('PERMISSION_DENIED', 4001, 'User denied')
    if (M.nimMode === 'fail') throw err('INVALID_TRANSACTION', -32602, 'Insufficient balance')
    M.nimLuna -= p.value
    return 'ab'.repeat(32)
  }
  window.nimiq = {
    listAccounts: async () => [OWN],
    getBalance: async () => M.nimLuna,
    isConsensusEstablished: async () => true,
    getBlockNumber: async () => 3456789,
    sendBasicTransaction: tx,
    sendBasicTransactionWithData: tx,
    on() { return this },
  }
  window.ethereum = {
    request: async ({ method, params }) => {
      M.calls.push({ method, params })
      switch (method) {
        case 'eth_requestAccounts': return [EVM_OWN]
        case 'eth_chainId': return M.chain
        case 'wallet_switchEthereumChain': M.chain = params[0].chainId; return null
        case 'eth_call': return '0x' + (250_000_000).toString(16).padStart(64, '0')
        case 'eth_getBalance': return '0x' + (10n ** 18n).toString(16)
        case 'eth_sendTransaction':
          await new Promise((r) => setTimeout(r, 400))
          if (M.evmMode === 'cancel') throw Object.assign(new Error('User rejected the request.'), { code: 4001 })
          return '0x' + 'cd'.repeat(32)
        case 'eth_getTransactionReceipt': return { status: '0x1' }
        default: throw new Error('unsupported ' + method)
      }
    },
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await ctx.addInitScript(mock, { OWN, EVM_OWN })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
const shot = async (name, full = false) => { await page.locator('.toast').waitFor({ state: 'detached', timeout: 6000 }).catch(() => {}); await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full && false }) }
const click = (t) => page.getByRole('button', { name: t }).first().click()
const check = async (cond, label) => { if (!cond) { console.log('FAIL', label); process.exitCode = 1 } else console.log('ok  ', label) }
const noHScroll = async (label) => check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no horizontal scroll: ${label}`)

await page.goto(URL)
await page.getByText('Split your money into pockets').first().waitFor()
await shot('01-welcome'); await noHScroll('welcome')
await click('Set up my pockets')
await shot('02-pick-pockets')
await click(/Create 4 pockets/)
await page.getByText('Your pockets').first().waitFor()
await shot('03-home-new'); await noHScroll('home')

// connect wallets
await click('Connect')
await click('Connect NIM wallet')
await page.getByText('5,000 NIM').first().waitFor()
await click('Connect USDT wallet')
await page.getByText('250 USDT').first().waitFor()
await shot('04-wallet', true)
await page.getByLabel('Back').click()
await page.getByText("5,000 NIM isn't in a pocket yet").first().waitFor()
await check(true, 'unassigned shows wallet balance')

// money in by rule
await click('Split it')
await click('Use all')
await shot('05-money-in-rule', true); await noHScroll('money in')
await check(await page.getByText('+2,000').isVisible() && await page.getByText('+1,250').isVisible(), 'rule split 40/25/20/15 computed')
await click(/Put 5,000 NIM in 4 pockets/)
await page.getByText('Ready to spend').first().waitFor()
await shot('06-home-funded')

// pay success with on-chain note
await page.locator('.dock').getByRole('button', { name: 'Pay' }).click()
await page.getByRole('radio', { name: /Food/ }).click()
await page.fill('#pay-to', SHOP)
await page.fill('#pay-amt', '42.5')
await page.fill('#pay-note', 'Groceries')
await page.getByText(/Attach "Pockets: Food"/).click()
await shot('07-pay-form', true); await noHScroll('pay')
await click(/Review 42.5 NIM payment/)
await shot('08-pay-review')
await click('Approve in Nimiq Pay')
await page.getByText('Approve in Nimiq Pay').first().waitFor()
await page.getByText('Payment sent').first().waitFor()
await shot('09-pay-success')
const call = await page.evaluate(() => window.__mock.calls.find((c) => c.value))
await check(call.value === 4250000 && call.recipient.replace(/ /g, '') === SHOP.replace(/ /g, '') && call.data === 'Pockets: Food - Groceries', `NIM tx params ${JSON.stringify(call)}`)
await check(await page.getByText('Food now has 1,207.5 NIM left').isVisible(), 'pocket deducted after success')

// cancel
await click('Back to Food')
await page.getByRole('button', { name: 'Pay' }).first().click()
await page.evaluate(() => { window.__mock.nimMode = 'cancel' })
await page.fill('#pay-to', SHOP); await page.fill('#pay-amt', '10')
await click(/Review 10 NIM/); await click('Approve in Nimiq Pay')
await page.getByText('Payment cancelled').first().waitFor()
await shot('10-pay-cancelled')
await check(await page.getByText('Food still has 1,207.5 NIM').isVisible(), 'cancel leaves pocket untouched')

// failure
await page.evaluate(() => { window.__mock.nimMode = 'fail' })
await click('Try again')
await click(/Review 10 NIM/); await click('Approve in Nimiq Pay')
await page.getByText("Payment didn't go through").first().waitFor()
await shot('11-pay-failed')
await page.evaluate(() => { window.__mock.nimMode = 'ok' })

// overspend
await click('Edit and try again')
await page.fill('#pay-amt', '1500')
await page.getByText("Food doesn't have enough").first().waitFor()
await shot('12-overspend', true)
await click(/Move 292.5 NIM in/)
await shot('13-move-sheet')
await page.locator('.sheet').getByRole('radio', { name: /Rent/ }).click()
await page.locator('.sheet').getByRole('button', { name: /^Move 292.5 NIM/ }).click()
await check(await page.getByText("Food doesn't have enough").count() === 0, 'move fixes overspend')
await page.getByLabel('Back').click()

// pocket detail history
await page.locator('.hero-title', { hasText: 'Food' }).waitFor()
await shot('14-pocket-detail', true)
await check(await page.locator('.entry').count() === 3, 'food history: in, pay, move')

// return to main balance
await page.locator('.round', { hasText: 'Return' }).click()
await page.fill('#return-amt', '10')
await shot('21-return-sheet')
await page.locator('.sheet').getByRole('button', { name: /^Return 10 NIM/ }).click()
await page.getByText('Back to main balance').first().waitFor()
await check(await page.locator('.entry').count() === 4, 'return to main balance logged')
await shot('22-after-return', true)

// USDT flow
await click('Add')
await page.getByRole('radio', { name: /USDT/ }).first().click()
await page.fill('#in-amt', '120')
await click(/Put 120 USDT in 1 pocket/)
await page.getByRole('button', { name: 'Pay' }).first().click()
await page.getByRole('radio', { name: /USDT/ }).first().click()
await page.fill('#pay-to', EVM_SHOP); await page.fill('#pay-amt', '15.75')
await page.evaluate(() => { window.__mock.chain = '0x1' }); await page.getByLabel('Back').click(); await page.getByRole('button', { name: 'Pay' }).first().click(); await page.getByRole('radio', { name: /USDT/ }).first().click(); await page.fill('#pay-to', EVM_SHOP); await page.fill('#pay-amt', '15.75')
await click(/Review 15.75 USDT/)
await shot('15-usdt-review-switch')
await click('Switch Nimiq Pay to Polygon')
await click('Approve in Nimiq Pay')
await page.getByText(/Paid and confirmed|Payment sent/).first().waitFor()
await page.getByText('Paid and confirmed').first().waitFor({ timeout: 15000 })
await shot('16-usdt-confirmed')
const evmTx = await page.evaluate(() => window.__mock.calls.find((c) => c.method === 'eth_sendTransaction'))
await check(evmTx.params[0].to === '0xc2132D05D31c914a87C6611C10748AEb04B58e8F' && evmTx.params[0].data.startsWith('0xa9059cbb') && evmTx.params[0].data.endsWith((15_750_000).toString(16).padStart(64, '0')), 'USDT transfer encoded to Polygon USDT contract with 6 decimals')

// mismatch: spend outside pockets
await click('All pockets')
await page.getByRole('radio', { name: /NIM/ }).first().click()
await page.evaluate(() => { window.__mock.nimLuna -= 30000000 })
await click('Wallet'); await page.getByLabel('Refresh balances').click(); await page.waitForTimeout(400); await page.getByLabel('Back').click()
await page.getByText('Your pockets plan more than your wallet holds').first().waitFor()
await shot('17-mismatch')
await click('Sync pockets')
await page.locator('.sheet').getByRole('radio', { name: /Fun/ }).click()
await page.locator('.sheet').getByRole('button', { name: /Take 290 NIM/ }).click()
await check(await page.getByText('Your pockets plan more than your wallet holds').count() === 0, 'mismatch resolved')

// edit + archive
await page.locator('.pcard', { hasText: 'Fun' }).click()
await page.getByLabel('Edit pocket').click()
await page.fill('#p-name', 'Weekend')
await page.getByRole('radio', { name: 'Sky' }).click()
await page.getByRole('radio', { name: 'travel' }).click()
await page.fill('#p-target', '600')
await shot('18-edit-pocket', true)
await click('Save changes')
await page.getByText('Weekend').first().waitFor()
await click('Archive pocket'); await page.getByRole('button', { name: 'Archive', exact: true }).click()
await page.getByText('Ready to spend').first().waitFor()
await check(await page.locator('.pcard', { hasText: 'Weekend' }).count() === 0, 'archived pocket hidden')
await shot('19-home-final', true)

// persistence
await page.reload()
await page.getByText('Ready to spend').first().waitFor()
await check(await page.locator('.pcard').count() === 3, 'state persists after reload')

// outside Nimiq Pay
const ctx2 = await browser.newContext({ viewport: { width: 375, height: 760 }, deviceScaleFactor: 2, isMobile: true })
const p2 = await ctx2.newPage()
await p2.goto(URL)
await p2.getByRole('button', { name: 'Set up my pockets' }).click()
await p2.getByRole('button', { name: /Create 4 pockets/ }).click()
await p2.getByText('Open Pockets in Nimiq Pay to pay').first().waitFor({ timeout: 8000 })
await p2.screenshot({ path: `${OUT}/20-outside-nimiq-pay.png` })
await check(true, 'browser fallback message')
console.log('page errors:', errors)
await browser.close()
