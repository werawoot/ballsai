import type { SupabaseClient } from '@supabase/supabase-js'
import { parseAppMode, type AppMode } from '@/lib/app-mode'

/**
 * The signed-in person's own mode (sql/122). RLS lets a person read only their own profile
 * row. Null when the column is not there yet or the read fails: callers treat that as compete,
 * the app every athlete had before the modes (lib/app-mode effectiveAppMode).
 */
export async function fetchMyAppMode(supabase: SupabaseClient, userId: string): Promise<AppMode | null> {
  try {
    const { data, error } = await supabase.from('profiles').select('app_mode').eq('id', userId).maybeSingle()
    return error ? null : parseAppMode((data as { app_mode?: unknown } | null)?.app_mode)
  } catch { return null }
}
