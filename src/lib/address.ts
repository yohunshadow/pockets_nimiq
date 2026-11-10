import { isAddress, getAddress } from 'viem'

const NIM_ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVXY'

/** Normalise a Nimiq user-friendly address: uppercase, grouped in blocks of 4. */
export function normalizeNimAddress(input: string): string {
  const raw = input.replace(/\s+/g, '').toUpperCase()
  return raw.replace(/(.{4})/g, '$1 ').trim()
}

/** Validates a Nimiq address (NQ + 2 check digits + 32 base32 chars, IBAN mod-97 checksum). */
export function isNimAddress(input: string): boolean {
  const raw = input.replace(/\s+/g, '').toUpperCase()
  if (!/^NQ\d{2}[0-9A-Z]{32}$/.test(raw)) return false
  for (const c of raw.slice(4)) if (!NIM_ALPHABET.includes(c)) return false
  const rearranged = raw.slice(4) + raw.slice(0, 4)
  const numeric = rearranged.split('').map((c) => (/[A-Z]/.test(c) ? (c.charCodeAt(0) - 55).toString() : c)).join('')
  let rem = 0
  for (let i = 0; i < numeric.length; i += 6) rem = Number(`${rem}${numeric.slice(i, i + 6)}`) % 97
  return rem === 1
}

export function isEvmAddress(input: string): boolean {
  return isAddress(input.trim(), { strict: false })
}

export function checksumEvm(input: string): `0x${string}` {
  return getAddress(input.trim())
}

export interface ParsedRecipient {
  address: string
  amount?: string
  message?: string
}

/**
 * Accepts a plain address or a payment request URI such as
 * `nimiq:NQ07...?amount=12.5&message=Lunch` (what Nimiq wallets put in request links / QR codes).
 */
export function parseRecipient(input: string): ParsedRecipient {
  const text = input.trim()
  const m = text.match(/^(?:nimiq:|ethereum:)?([^?]+)(?:\?(.*))?$/i)
  if (!m) return { address: text }
  const params = new URLSearchParams(m[2] ?? '')
  return {
    address: m[1].trim(),
    amount: params.get('amount') ?? undefined,
    message: params.get('message') ?? params.get('label') ?? undefined,
  }
}

export function shortAddress(addr: string): string {
  const a = addr.trim()
  if (a.startsWith('0x')) return `${a.slice(0, 6)}…${a.slice(-4)}`
  const n = normalizeNimAddress(a)
  return `${n.slice(0, 9)} … ${n.slice(-4)}`
}
