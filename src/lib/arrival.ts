/**
 * Detects money arriving in the wallet, per asset, without a backend.
 * We remember the last wallet balance we saw for the connected address(es). When it goes up,
 * the difference is "pending" until the user splits it, puts it somewhere, or says later.
 */
export interface Seen { bal: string, who: string }

export interface Observation { seen: Seen, pending: bigint, arrivedNow: bigint }

export function observe(prev: Seen | undefined, pending: bigint, now: bigint, who: string, enabled: boolean): Observation {
  const seen = { bal: now.toString(), who }
  // First run, or a different wallet: just remember the balance. Money already there is not "new".
  if (!prev || prev.who !== who) return { seen, pending: 0n, arrivedNow: 0n }
  const delta = now - BigInt(prev.bal)
  if (delta > 0n) return enabled ? { seen, pending: pending + delta, arrivedNow: delta } : { seen, pending, arrivedNow: 0n }
  // Balance went down (spent outside Pockets, or paid from a pocket): shrink what is still waiting.
  const left = pending + delta
  return { seen, pending: left > 0n ? left : 0n, arrivedNow: 0n }
}

/** What the arrival card offers: never more than is actually unassigned right now. */
export function offerable(pending: bigint, free: bigint | null): bigint {
  if (free === null || free <= 0n || pending <= 0n) return 0n
  return pending < free ? pending : free
}
