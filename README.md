# Pockets

**Split your money into pockets. Pay from the right one.**

Live app: https://pockets-topaz.vercel.app
Open in Nimiq Pay: https://nimpay.app/miniapps/open/pockets-topaz.vercel.app
Source: https://github.com/yohunshadow/pockets_nimiq

Pockets is an envelope-budget Mini App for [Nimiq Pay](https://nimiq.dev/mini-apps). When money arrives in your wallet, you split it into named pockets (Rent, Food, Savings, Fun, or your own). Each pocket shows what is left. When you pay someone, you pick the pocket, pay with **NIM or USDT** through Nimiq Pay's own approval dialog, and that pocket goes down.

Built for the Nimiq Mini Apps Competition, Cycle III, category **Save**.

## What it does

- **Money in, sorted.** Split what's in your wallet across pockets by your rule (e.g. 40/25/20/15 %), into one pocket, or with custom amounts. Pockets reads your real NIM and USDT balances, so it shows what is *not in a pocket yet* and will not let you plan money you don't have.
- **New money? One tap.** (v1.1) When Pockets opens, comes back to the foreground, or you refresh, it re-reads your real NIM and USDT balances. If your wallet went up since the last check, a card says **"+1,000 NIM arrived"**, previews the split by your saved rule, and puts it into your pockets with one tap **Split by my rule**. Or choose **One pocket**, **Custom**, or **Later**. NIM and USDT are tracked separately. Nothing is ever sent: pockets are allocations only.
- **Back up and restore.** (v1.1) Wallet → More → **Back up or restore**. Download a versioned JSON file, scan a QR code, or copy a compact code (`PKT1.…`). Restore from the file or a pasted code on any device (also from the welcome screen): Pockets checks the format and version, shows a preview of the pockets, balances and history it will restore, and asks before overwriting.
- **See what's left.** Every pocket shows its remaining NIM and USDT, an optional monthly budget/goal bar, and what you spent this month.
- **Pay from a pocket.** Recipient, amount, NIM or USDT, review screen ("42.5 NIM to NQ51 … from Food, Food 1,250 → 1,207.5"), then the real Nimiq Pay payment. Success, cancellation, failure and "unknown outcome" each have their own calm screen. A pocket is only charged after Nimiq Pay returns a transaction hash; USDT payments are tracked until Polygon confirms, and un-charged if they fail on-chain.
- **Not enough in the pocket?** Pockets says so and offers a one-tap move from another pocket.
- **Wallet and pockets disagree?** If you spent outside Pockets, the home screen explains the gap and lets you take it out of the right pocket.
- **History per pocket**: money in, payments (with explorer links), moves, adjustments.
- **Create / edit / archive / restore** pockets with Nimiq palette colors and icons. Archiving releases the remainder back to "not in a pocket".
- **Receive**: show your NIM or Polygon address and QR, then split the money in.
- Pastes `nimiq:NQ…?amount=…&message=…` payment-request links and validates Nimiq address checksums and Polygon addresses (and warns when you paste the wrong kind).

## How payments work (non-custodial)

Pockets **never holds funds, never sees keys, and has no backend**. Pockets are budget allocations on top of your own Nimiq Pay wallet, stored in `localStorage` on your device.

| | NIM | USDT |
|---|---|---|
| Provider | Nimiq provider via `@nimiq/mini-app-sdk` `init()` | `window.ethereum` (EIP-1193) injected by Nimiq Pay |
| Connect | `listAccounts()` (user approves) | `eth_requestAccounts` (user approves) |
| Balance | `getBalance(address)` (no prompt) | ERC-20 `balanceOf` via `eth_call` on Polygon, plus POL for gas |
| Pay | `sendBasicTransaction` / `sendBasicTransactionWithData` (optional public memo "Pockets: Food - note", max 64 bytes) | `wallet_switchEthereumChain` to Polygon `0x89` (separate tap), then ERC-20 `transfer` on USDT `0xc2132D05D31c914a87C6611C10748AEb04B58e8F` (6 decimals) via `eth_sendTransaction` |
| Confirm | Hash returned = sent to the network (shown as "Sent", with explorer link) | `eth_getTransactionReceipt` polling: confirmed / failed |
| Network | Follows `window.nimiqPay.network` (mainnet or testnet) | Polygon mainnet |

Other Nimiq features used: consensus status (`isConsensusEstablished`), host network detection (`getHostNetwork`), on-chain transaction memos, `nimiq:` request links, Nimiq address checksum validation, Nimiq Pay deeplink sharing (`https://nimpay.app/miniapps/open/<host>`).

No approval dialog opens on page load. Every confirmation-requiring call is behind its own button press. Read-only Polygon calls fall back to a public RPC (publicnode / drpc) when the wallet is not on Polygon; no API keys are used.

## Auto-split: how arrivals are detected

No backend, no indexer. After every balance read Pockets remembers the last wallet balance it saw per asset, tied to the connected address(es) (`seen` in local state).

- **First run, or a different wallet:** the balance is only recorded. Money already there shows as "not in a pocket" as before, not as "arrived".
- **Balance went up:** the difference is added to "arrived" for that asset and the card appears. It never offers more than is actually unassigned.
- **Balance went down** (paid from a pocket, or spent outside Pockets): no card. Anything still waiting shrinks by the drop; the existing "Spent outside Pockets" sync handles the rest.
- **Later / ✕:** the card goes away and stays away after reloads. The money stays under "Not in a pocket" until you split it. Only the next new arrival brings the card back.
- **Settings:** Wallet → **Auto-split**: switch it on/off and **Edit split rule** (percent per pocket, must add up to 1–100%; anything under 100% stays unassigned). The same rule is used by "By my rule" in Money in.

## Backup format

```json
{ "format": "pockets-backup", "version": 1, "app": "Pockets", "exportedAt": "2026-12-11T08:00:00.000Z",
  "data": { "pockets": [...], "entries": [...], "settings": { "autoSplit": true, "viewAsset": "NIM" } } }
```

- Contains **only Pockets' own data**: pockets (name, color, icon, rule share, monthly target, archived), history and settings. It is built from a whitelist, so it never contains keys, secrets or wallet addresses; you reconnect your wallet on the new device. Device-only arrival tracking is not exported either.
- **Code:** `PKT1.z.` + base64url of deflate-raw compressed JSON (`PKT1.j.` uncompressed when the browser has no `CompressionStream`). Codes up to 1,200 characters also get a QR code; longer histories use the file or copy/paste.
- **Restore** validates the format, version (newer versions are refused with a clear message), every pocket and entry (types, colors, icons, integer amounts, entries must point at a pocket in the backup) and then shows a preview before replacing anything. The current device's wallet connection is kept.

## Run it

Requirements: Node.js 22+, Nimiq Pay on a phone on the same Wi-Fi.

```bash
npm install
npm run dev          # Vite with host: true, port 5173
```

Then on the phone: **Nimiq Pay → Mini Apps → Custom URL** and enter the **Network** URL Vite prints (e.g. `http://192.168.1.42:5173`). Do not use `localhost`.

Test without real funds: in Nimiq Pay, open the menu and long-press **Settings** for 10 seconds, choose **Testnet**, then tap **Get free NIM**. (Testnet affects NIM only; USDT stays on Polygon mainnet and needs a little POL for gas.)

Production build (static files, host anywhere with HTTPS, e.g. GitHub Pages, Netlify, Vercel, Cloudflare Pages):

```bash
npm run build        # outputs dist/
npm run preview      # serves dist/ on port 4173
```

Share link once hosted: `https://nimpay.app/miniapps/open/<your-domain>`.

### Automated tests

```bash
npm test                     # unit tests (node:test): split rule, arrival detection, backup encode/validate/restore
npm run build && npm run preview &
npm run test:features        # v1.1 auto-split + backup/restore, mobile and desktop viewports, screenshots in screenshots/v1.1
npm run test:e2e             # the original end-to-end flow
```

`tests/e2e.mjs` drives the built app in headless Chrome against a **test double** of the two Nimiq Pay providers (it lives only in the test, never in the app) and checks onboarding, connect, rule split, NIM pay success/cancel/failure, overspend + move, history, USDT switch-chain + transfer encoding + confirmation, wallet mismatch sync, edit/archive, persistence and the outside-Nimiq-Pay fallback. It also writes the screenshots in `screenshots/`.

```bash
npm run build && npm run preview &   # then:
CHROME_PATH=/path/to/chrome npm run test:e2e
```

## Stack

React 19 + TypeScript + Vite, `@nimiq/mini-app-sdk`, `viem` (ABI encoding), `qrcode`. Type: Bricolage Grotesque (display and numbers), Mulish (Nimiq's Muli, body) and Fira Mono (addresses), all via Fontsource under the SIL OFL. Colors: official Nimiq palette. The Nimiq hexagon in `public/` is the unmodified asset from the [Nimiq Design Kit](https://nimiq.dev/design-kit). The Pockets app mark is original.

## Privacy

No analytics, no tracking, no server. Pocket names, splits and history stay on your device (back them up from Wallet → More → Back up or restore; backups never contain keys, secrets or addresses). Transaction memos are only attached when you tick the box, and the app tells you they are public.

## License

MIT, see [LICENSE](LICENSE).
