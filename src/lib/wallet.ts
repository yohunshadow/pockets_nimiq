import { init, getHostNetwork, NimiqProviderError, type NimiqProvider } from '@nimiq/mini-app-sdk'
import { createPublicClient, encodeFunctionData, fallback, formatUnits, http, type Hex } from 'viem'
import { polygon } from 'viem/chains'
import { DECIMALS, type Asset } from './amount'
import { checksumEvm } from './address'

/** USDT on Polygon (official Nimiq Pay docs, 6 decimals). */
export const USDT_POLYGON = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F' as const
export const POLYGON_CHAIN_ID = '0x89'

const ERC20_ABI = [
  { name: 'balanceOf', type: 'function', stateMutability: 'view', inputs: [{ name: 'account', type: 'address' }], outputs: [{ name: '', type: 'uint256' }] },
  { name: 'transfer', type: 'function', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ name: '', type: 'bool' }] },
] as const

interface Eip1193 {
  request(args: { method: string, params?: unknown[] | object }): Promise<unknown>
  on?(event: string, listener: (...args: any[]) => void): void
}
declare global {
  interface Window { ethereum?: Eip1193 }
}

/** Read-only Polygon client used only when the wallet is not on Polygon yet (no keys, no secrets). */
const polygonReader = createPublicClient({
  chain: polygon,
  transport: fallback([http('https://polygon-bor-rpc.publicnode.com'), http('https://polygon.drpc.org'), http()]),
})

let nimiqPromise: Promise<NimiqProvider> | null = null

/** Waits for the Nimiq provider that Nimiq Pay injects. Rejects outside Nimiq Pay. */
export function getNimiq(timeout = 6000): Promise<NimiqProvider> {
  if (!nimiqPromise) {
    nimiqPromise = init({ timeout }).catch((e) => {
      nimiqPromise = null
      throw e
    })
  }
  return nimiqPromise
}

export function hasEthereum() {
  return typeof window !== 'undefined' && !!window.ethereum
}

export function nimNetwork(): 'mainnet' | 'testnet' {
  return getHostNetwork() ?? 'mainnet'
}

export type PayErrorKind = 'cancelled' | 'failed' | 'unknown-outcome'
export class PayError extends Error {
  kind: PayErrorKind
  detail?: string
  constructor(kind: PayErrorKind, message: string, detail?: string) {
    super(message)
    this.kind = kind
    this.detail = detail
  }
}

/** Turns any provider error into a calm, user-readable PayError. */
export function toPayError(error: unknown): PayError {
  if (error instanceof PayError) return error
  if (NimiqProviderError.is(error)) {
    switch (error.type) {
      case 'PERMISSION_DENIED': return new PayError('cancelled', 'You cancelled in Nimiq Pay.')
      case 'INVALID_TRANSACTION': return new PayError('failed', 'Nimiq Pay rejected the payment details. Check the address and amount.', error.message)
      case 'NETWORK_ERROR': return new PayError('unknown-outcome', 'Nimiq Pay could not reach the network. Check your wallet history before trying again.', error.message)
      case 'UNKNOWN_REQUEST': return new PayError('failed', 'This version of Nimiq Pay does not support this request. Please update Nimiq Pay.', error.message)
      default: return new PayError('failed', 'Nimiq Pay could not complete the payment.', `${error.type}: ${error.message}`)
    }
  }
  const e = error as { code?: number, message?: string, shortMessage?: string }
  const msg = e?.shortMessage ?? e?.message ?? String(error)
  if (e?.code === 4001 || /user (rejected|denied|cancel)/i.test(msg)) return new PayError('cancelled', 'You cancelled in Nimiq Pay.')
  if (e?.code === 4902) return new PayError('failed', 'Polygon is not set up in your wallet yet.', msg)
  if (/insufficient funds|gas/i.test(msg)) return new PayError('failed', 'Not enough POL on Polygon to pay the network fee.', msg)
  if (/timed? ?out|network/i.test(msg)) return new PayError('unknown-outcome', 'The network did not answer in time. Check your wallet history before trying again.', msg)
  return new PayError('failed', 'The payment could not be sent.', msg)
}

// ---------- NIM ----------

export async function connectNim(): Promise<string[]> {
  const nimiq = await getNimiq()
  return nimiq.listAccounts()
}

export async function nimBalance(addresses: string[]): Promise<bigint | null> {
  const nimiq = await getNimiq()
  if (typeof nimiq.getBalance !== 'function') return null
  const values = await Promise.all(addresses.map((a) => nimiq.getBalance(a)))
  return values.reduce((s, v) => s + BigInt(Math.round(v)), 0n)
}

export async function nimStatus(): Promise<{ consensus: boolean, block: number | null }> {
  const nimiq = await getNimiq()
  const [consensus, block] = await Promise.all([
    nimiq.isConsensusEstablished().catch(() => false),
    nimiq.getBlockNumber().catch(() => null),
  ])
  return { consensus: !!consensus, block: typeof block === 'number' ? block : null }
}

/** Real NIM payment from the user's own wallet. Nimiq Pay shows its native approval dialog. */
export async function payNim(opts: { recipient: string, luna: bigint, data?: string }): Promise<string> {
  const nimiq = await getNimiq()
  const value = Number(opts.luna)
  if (!Number.isSafeInteger(value) || value <= 0) throw new PayError('failed', 'That amount is too large to send in one payment.')
  try {
    if (opts.data) return await nimiq.sendBasicTransactionWithData({ recipient: opts.recipient, value, data: opts.data })
    return await nimiq.sendBasicTransaction({ recipient: opts.recipient, value })
  }
  catch (e) {
    throw toPayError(e)
  }
}

/** Trim a note to the 64-byte UTF-8 limit for NIM transaction data. */
export function fitTxData(text: string, max = 64): string {
  const enc = new TextEncoder()
  let out = ''
  for (const ch of text) {
    if (enc.encode(out + ch).length > max) break
    out += ch
  }
  return out
}

// ---------- USDT (Polygon) ----------

function eth(): Eip1193 {
  if (!window.ethereum) throw new PayError('failed', 'Open Pockets inside Nimiq Pay to pay with USDT.')
  return window.ethereum
}

export async function connectEvm(): Promise<`0x${string}`> {
  const accounts = (await eth().request({ method: 'eth_requestAccounts' })) as string[]
  if (!accounts?.[0]) throw new PayError('failed', 'Nimiq Pay returned no USDT account.')
  return checksumEvm(accounts[0])
}

export async function evmChainId(): Promise<string | null> {
  try {
    return ((await eth().request({ method: 'eth_chainId' })) as string).toLowerCase()
  }
  catch {
    return null
  }
}

export async function switchToPolygon(): Promise<void> {
  try {
    await eth().request({ method: 'wallet_switchEthereumChain', params: [{ chainId: POLYGON_CHAIN_ID }] })
  }
  catch (e) {
    const err = e as { code?: number }
    if (err?.code === 4902) {
      await eth().request({
        method: 'wallet_addEthereumChain',
        params: [{ chainId: POLYGON_CHAIN_ID, chainName: 'Polygon', nativeCurrency: { name: 'POL', symbol: 'POL', decimals: 18 }, rpcUrls: ['https://polygon-rpc.com'], blockExplorerUrls: ['https://polygonscan.com'] }],
      }).catch((e2) => { throw toPayError(e2) })
      return
    }
    throw toPayError(e)
  }
}

/** USDT + POL (gas) balances. Uses the wallet's RPC when it's on Polygon, else a public read-only RPC. */
export async function evmBalances(address: `0x${string}`): Promise<{ usdt: bigint, pol: bigint }> {
  const data = encodeFunctionData({ abi: ERC20_ABI, functionName: 'balanceOf', args: [address] })
  if (hasEthereum() && (await evmChainId()) === POLYGON_CHAIN_ID) {
    try {
      const [raw, pol] = await Promise.all([
        eth().request({ method: 'eth_call', params: [{ to: USDT_POLYGON, data }, 'latest'] }) as Promise<Hex>,
        eth().request({ method: 'eth_getBalance', params: [address, 'latest'] }) as Promise<Hex>,
      ])
      return { usdt: BigInt(raw), pol: BigInt(pol) }
    }
    catch { /* fall through to public reader */ }
  }
  const [usdt, pol] = await Promise.all([
    polygonReader.readContract({ address: USDT_POLYGON, abi: ERC20_ABI, functionName: 'balanceOf', args: [address] }),
    polygonReader.getBalance({ address }),
  ])
  return { usdt, pol }
}

export function formatPol(wei: bigint) {
  const n = Number(formatUnits(wei, 18))
  return n === 0 ? '0' : n < 0.001 ? '<0.001' : n.toFixed(3)
}

/** Real USDT transfer on Polygon from the user's own wallet (ERC-20 transfer, approved in Nimiq Pay). */
export async function payUsdt(opts: { from: `0x${string}`, to: string, units: bigint }): Promise<Hex> {
  if ((await evmChainId()) !== POLYGON_CHAIN_ID) throw new PayError('failed', 'Switch to Polygon first.')
  const data = encodeFunctionData({ abi: ERC20_ABI, functionName: 'transfer', args: [checksumEvm(opts.to), opts.units] })
  try {
    return (await eth().request({
      method: 'eth_sendTransaction',
      params: [{ from: opts.from, to: USDT_POLYGON, data, value: '0x0' }],
    })) as Hex
  }
  catch (e) {
    throw toPayError(e)
  }
}

/** Polls for a Polygon receipt. Resolves 'confirmed' | 'failed' | 'pending' (gave up waiting). */
export async function waitForUsdtReceipt(hash: Hex, timeoutMs = 120_000): Promise<'confirmed' | 'failed' | 'pending'> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      let receipt: { status?: string } | null = null
      if (hasEthereum() && (await evmChainId()) === POLYGON_CHAIN_ID) {
        receipt = (await eth().request({ method: 'eth_getTransactionReceipt', params: [hash] })) as { status?: string } | null
      }
      else {
        const r = await polygonReader.getTransactionReceipt({ hash }).catch(() => null)
        receipt = r ? { status: r.status === 'success' ? '0x1' : '0x0' } : null
      }
      if (receipt?.status) return receipt.status === '0x1' ? 'confirmed' : 'failed'
    }
    catch { /* keep polling */ }
    await new Promise((r) => setTimeout(r, 3000))
  }
  return 'pending'
}

export function explorerUrl(asset: Asset, hash: string): string {
  if (asset === 'USDT') return `https://polygonscan.com/tx/${hash}`
  return nimNetwork() === 'testnet' ? `https://test.nimiq.watch/#${hash}` : `https://nimiq.watch/#${hash}`
}

export const UNIT = (asset: Asset) => 10n ** BigInt(DECIMALS[asset])
