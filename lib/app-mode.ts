// The app's two modes (owner, 4 Dec 2026; sql/122 profiles.app_mode): DOENSAI opens as a
// training app, and an athlete moves to the competition side when they want to. The mode only
// chooses tabs and the landing page; it grants nothing and changes no privacy setting. RLS and
// the guardian consent trigger decide what anyone may see or do, in either mode.

export const APP_MODES = ['training', 'compete'] as const
export type AppMode = typeof APP_MODES[number]

/** Fired in the browser after a switch, so the bottom bar follows without a reload. */
export const APP_MODE_EVENT = 'bds:app-mode'

export function parseAppMode(value: unknown): AppMode | null {
  return typeof value === 'string' && (APP_MODES as readonly string[]).includes(value) ? value as AppMode : null
}

/**
 * The mode to act on. Unknown (sql/122 not applied yet, or a read that failed) is compete:
 * the app every athlete had before the modes, so nothing changes under anyone.
 */
export function effectiveAppMode(mode: AppMode | null): AppMode {
  return mode ?? 'compete'
}

/** Where an athlete in this mode starts. */
export function appModeLanding(mode: AppMode): '/training' | '/profile' {
  return mode === 'training' ? '/training' : '/profile'
}

/** What the switch can say about a refusal. */
export function appModeProblem(error: { code?: string; message?: string } | null): 'notReady' | 'failed' | null {
  if (!error) return null
  return error.code === 'PGRST202' || error.code === '42883' ? 'notReady' : 'failed'
}
