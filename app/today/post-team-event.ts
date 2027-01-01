/** One action on a team session (POST /api/team-events). `body` is the route's answer, an error's code and words included;
 * null when nothing came back. */
export async function postTeamEvent(action: 'respond' | 'remind', data: Record<string, string>): Promise<{ ok: boolean; status: number; body: { data?: unknown; error?: string; code?: string } | null }> {
  const response = await fetch('/api/team-events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, data }) }).catch(() => null)
  return { ok: response?.ok ?? false, status: response?.status ?? 0, body: await response?.json().catch(() => null) ?? null }
}
