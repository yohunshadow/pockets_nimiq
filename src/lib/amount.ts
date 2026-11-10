export type Asset = 'NIM' | 'USDT'

export const ASSETS: Asset[] = ['NIM', 'USDT']

/** Base-unit decimals. 1 NIM = 100,000 Luna. USDT on Polygon uses 6 decimals. */
export const DECIMALS: Record<Asset, number> = { NIM: 5, USDT: 6 }

/** How many fraction digits we show in the UI. */
const SHOWN: Record<Asset, number> = { NIM: 2, USDT: 2 }

/** Parse a user-typed decimal string into base units. Returns null when invalid. */
export function parseAmount(input: string, asset: Asset): bigint | null {
  const clean = input.replace(/[\s,_']/g, '').replace(/^\./, '0.')
  if (!/^\d+(\.\d*)?$/.test(clean)) return null
  const [whole, frac = ''] = clean.split('.')
  const d = DECIMALS[asset]
  if (frac.length > d) return null
  return BigInt(whole) * 10n ** BigInt(d) + BigInt((frac + '0'.repeat(d)).slice(0, d) || '0')
}

/** Format base units for display, e.g. 1234500000n NIM -> "12,345". */
export function formatAmount(units: bigint, asset: Asset, opts: { exact?: boolean, sign?: boolean } = {}): string {
  const d = DECIMALS[asset]
  const neg = units < 0n
  const abs = neg ? -units : units
  const base = 10n ** BigInt(d)
  const whole = abs / base
  let frac = (abs % base).toString().padStart(d, '0')
  frac = opts.exact ? frac.replace(/0+$/, '') : frac.slice(0, SHOWN[asset]).replace(/0+$/, '')
  // Show tiny non-zero amounts honestly instead of rounding them to 0.
  if (!opts.exact && whole === 0n && frac === '' && abs > 0n) frac = (abs % base).toString().padStart(d, '0').replace(/0+$/, '')
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const s = frac ? `${wholeStr}.${frac}` : wholeStr
  return `${neg ? '−' : opts.sign && units > 0n ? '+' : ''}${s}`
}

/** Plain decimal string (no grouping) for prefilling inputs. */
export function toInput(units: bigint, asset: Asset): string {
  return formatAmount(units, asset, { exact: true }).replace(/,/g, '').replace('−', '-')
}

export function assetLabel(asset: Asset) {
  return asset === 'NIM' ? 'NIM' : 'USDT'
}

export function sum(values: bigint[]) {
  return values.reduce((a, b) => a + b, 0n)
}
