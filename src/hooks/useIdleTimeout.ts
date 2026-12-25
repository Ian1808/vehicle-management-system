import { useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { idleState } from '@/lib/idleTimeout'
import { fetchIdleTimeout, markActivity, onIdleTimeoutChanged, readLastActivity } from '@/services/sessionService'

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const
const REFRESH_SETTING_MS = 5 * 60_000
const WRITE_EVERY_MS = 2000

/**
 * Calls `onExpire` once after the admin's chosen time without activity in any tab.
 * Returns the seconds left while the warning should show, otherwise null.
 */
export function useIdleTimeout(supabase: SupabaseClient, enabled: boolean, onExpire: () => void): number | null {
    const [secondsLeft, setSecondsLeft] = useState<number | null>(null)
    const expire = useRef(onExpire)
    useEffect(() => {
        expire.current = onExpire
    })

    useEffect(() => {
        if (!enabled) return
        let minutes: number | null = null
        let done = false
        let written = 0

        const check = () => {
            if (done) return
            const state = idleState(readLastActivity() ?? Date.now(), minutes, Date.now())
            setSecondsLeft(state.kind === 'warning' ? state.secondsLeft : null)
            if (state.kind === 'expired') {
                done = true
                expire.current()
            }
        }
        const onActivity = () => {
            if (Date.now() - written < WRITE_EVERY_MS) return
            // Checked first: moving the mouse after a computer wakes up must not revive an expired session.
            check()
            if (done) return
            written = Date.now()
            markActivity(written)
            setSecondsLeft(null)
        }
        const refresh = async () => {
            const latest = await fetchIdleTimeout(supabase)
            if (latest !== undefined) minutes = latest
        }

        if (!readLastActivity()) markActivity()
        refresh()
        const checking = setInterval(check, 1000)
        const refreshing = setInterval(refresh, REFRESH_SETTING_MS)
        const stopListening = onIdleTimeoutChanged(refresh)
        for (const name of ACTIVITY_EVENTS) window.addEventListener(name, onActivity, { capture: true, passive: true })
        return () => {
            done = true
            clearInterval(checking)
            clearInterval(refreshing)
            stopListening()
            for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, onActivity, { capture: true })
        }
    }, [supabase, enabled])

    return secondsLeft
}
