// Rules for signing people out after a time without activity. Pure functions, no I/O.
// The time is chosen by an admin (public.app_settings); null means the timer is off.

/** How long the "still there?" notice shows before the sign-out. */
export const WARNING_SECONDS = 60

export const TIMEOUT_CHOICES = [5, 10, 15, 30, 60, 120, 240, 480] as const

export type IdleState = { kind: 'active' } | { kind: 'warning'; secondsLeft: number } | { kind: 'expired' }

/** Times are in milliseconds. A last activity in the future (a changed clock) counts as active. */
export function idleState(lastActivity: number, minutes: number | null, now: number): IdleState {
    if (!minutes) return { kind: 'active' }
    const secondsLeft = Math.ceil((lastActivity + minutes * 60_000 - now) / 1000)
    if (secondsLeft <= 0) return { kind: 'expired' }
    return secondsLeft <= WARNING_SECONDS ? { kind: 'warning', secondsLeft } : { kind: 'active' }
}

export function timeoutLabel(minutes: number | null): string {
    if (!minutes) return 'Never'
    if (minutes % 60) return `${minutes} minutes`
    return minutes === 60 ? '1 hour' : `${minutes / 60} hours`
}
