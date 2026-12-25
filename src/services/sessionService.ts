import type { SupabaseClient } from '@supabase/supabase-js'

export type SignOutAction = 'sign_out' | 'sign_out_idle' | 'exit_login_as'

const LAST_ACTIVITY = 'vms_last_activity'
const SETTING_CHANGED = 'vms-idle-timeout-changed'
/** A slow or failed log entry must not keep someone signed in. */
const LOG_WAIT_MS = 3000

// Shared by every tab in this browser, so working in one keeps the others signed in.
export function readLastActivity(): number | null {
    return Number(window.localStorage.getItem(LAST_ACTIVITY)) || null
}

export function markActivity(now = Date.now()) {
    window.localStorage.setItem(LAST_ACTIVITY, String(now))
}

/** The admin's choice in minutes, null when off, or undefined when it could not be read. */
export async function fetchIdleTimeout(supabase: SupabaseClient): Promise<number | null | undefined> {
    const { data, error } = await supabase.from('app_settings').select('idle_timeout_minutes').maybeSingle()
    return error ? undefined : (data?.idle_timeout_minutes ?? null)
}

export async function saveIdleTimeout(supabase: SupabaseClient, minutes: number | null) {
    const { data, error } = await supabase
        .from('app_settings')
        .update({ idle_timeout_minutes: minutes, updated_at: new Date().toISOString() })
        .eq('id', true)
        .select('id')
    if (error) throw new Error(error.message)
    if (!data?.length) throw new Error('Only an administrator can change this.')
    window.dispatchEvent(new Event(SETTING_CHANGED))
}

export function onIdleTimeoutChanged(listener: () => void): () => void {
    window.addEventListener(SETTING_CHANGED, listener)
    return () => window.removeEventListener(SETTING_CHANGED, listener)
}

/** Adds the sign-out to the activity log. Call it while the session still exists. */
export async function logSignOut(supabase: SupabaseClient, action: SignOutAction) {
    const logged = supabase.rpc('audit_sign_out', { p_action: action }).then(({ error }) => {
        if (error) console.warn('Could not record the sign-out:', error.message)
    })
    await Promise.race([logged, new Promise((resolve) => setTimeout(resolve, LOG_WAIT_MS))])
}

/** Records the sign-out and ends the session. Open tabs take turns, so it is recorded once. */
export async function endSession(supabase: SupabaseClient, action: SignOutAction) {
    const run = async () => {
        const { data } = await supabase.auth.getSession()
        if (!data.session) return
        await logSignOut(supabase, action)
        // The timer only ends this browser's session, not the same person's other devices.
        await supabase.auth.signOut(action === 'sign_out_idle' ? { scope: 'local' } : undefined)
    }
    if (navigator.locks) await navigator.locks.request('vms-sign-out', run)
    else await run()
}
