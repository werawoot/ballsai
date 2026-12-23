// The totals of admin_training_funnel (sql/126) as steps for /admin/training. Counts only: the
// function returns no names or ids.
export const FUNNEL_STEPS = ['signed_up', 'athletes', 'started', 'trained', 'trained_3', 'returned'] as const
export type FunnelStep = (typeof FUNNEL_STEPS)[number]
export const FUNNEL_DAYS = [7, 30, 90] as const

export const funnelDays = (value: string | undefined) => FUNNEL_DAYS.find(days => String(days) === value) ?? 30

/** Each step with its share: of the step before, and for the last two of everyone who trained
 * (they are two different questions, not one after the other). No share of nobody. */
export function funnelSteps(data: unknown): { key: FunnelStep; count: number; percent: number | null }[] | null {
  if (!data || typeof data !== 'object') return null
  const row = data as Record<string, unknown>
  if (!FUNNEL_STEPS.every(key => typeof row[key] === 'number')) return null
  const count = (key: FunnelStep) => row[key] as number
  return FUNNEL_STEPS.map((key, index) => {
    const of = index === 0 ? null : count(index > 3 ? 'trained' : FUNNEL_STEPS[index - 1])
    return { key, count: count(key), percent: of ? Math.round(count(key) / of * 100) : null }
  })
}
