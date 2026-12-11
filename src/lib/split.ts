/** Pure split-rule math, shared by Money in and the auto-split card. */
export interface ShareRow { id: string, share: number }
export interface PlanRow { id: string, units: bigint }

export function ruleTotal(rows: ShareRow[]): number {
  return rows.reduce((a, r) => a + (Number(r.share) || 0), 0)
}

/** A rule can be applied when it adds up to more than 0% and at most 100%. */
export function ruleValid(rows: ShareRow[]): boolean {
  const t = ruleTotal(rows)
  return t > 0 && t <= 100
}

/**
 * Split `units` by percentage shares. If the rule adds to 100%, the last pocket absorbs rounding
 * so nothing is lost. If it adds to less, the rest stays out of the pockets.
 */
export function splitByRule(units: bigint, rows: ShareRow[]): PlanRow[] {
  const total = ruleTotal(rows)
  if (units <= 0n || total <= 0 || total > 100) return []
  const active = rows.filter((r) => (Number(r.share) || 0) > 0)
  const out: PlanRow[] = []
  let given = 0n
  active.forEach((r, i) => {
    const pct = BigInt(Math.round((Number(r.share) || 0) * 100))
    const u = i === active.length - 1 && total === 100 ? units - given : (units * pct) / 10000n
    given += u
    out.push({ id: r.id, units: u })
  })
  return out
}
