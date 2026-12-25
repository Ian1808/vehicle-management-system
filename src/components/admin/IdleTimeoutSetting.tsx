"use client"

import { useEffect, useMemo, useState } from 'react'
import { errorMessage } from '@/lib/errors'
import { TIMEOUT_CHOICES, timeoutLabel } from '@/lib/idleTimeout'
import { fetchIdleTimeout, saveIdleTimeout } from '@/services/sessionService'
import { createClient } from '@/utils/supabase/client'

/** Lets an admin choose how long anyone can be inactive before they are signed out. */
export default function IdleTimeoutSetting() {
    const supabase = useMemo(() => createClient(), [])
    const [minutes, setMinutes] = useState<number | null>(null)
    const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'unavailable'>('loading')
    const [note, setNote] = useState<{ text: string; failed: boolean } | null>(null)

    useEffect(() => {
        fetchIdleTimeout(supabase).then((current) => {
            setMinutes(current ?? null)
            setState(current === undefined ? 'unavailable' : 'ready')
        })
    }, [supabase])

    async function choose(next: number | null) {
        setState('saving')
        setNote(null)
        try {
            await saveIdleTimeout(supabase, next)
            setMinutes(next)
            setNote({ text: 'Saved. Screens already open follow within 5 minutes.', failed: false })
        } catch (err) {
            setNote({ text: errorMessage(err, 'Could not save. Try again.'), failed: true })
        } finally {
            setState('ready')
        }
    }

    const choices: number[] = [...TIMEOUT_CHOICES]
    if (minutes && !choices.includes(minutes)) choices.push(minutes)

    return (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="min-w-0 flex-[1_1_18rem]">
                <label htmlFor="idle-timeout" className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                    Sign out after no activity
                </label>
                <p className="mt-0.5 text-[13px] text-zinc-600 dark:text-zinc-400">
                    {state === 'unavailable'
                        ? 'Not available yet. Run migrations/009_sign_out_timer.sql in Supabase, then refresh.'
                        : 'Applies to every account, including admins. A notice shows for the last minute.'}
                </p>
                <p role="status" className={`text-[13px] font-medium ${note?.failed ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                    {note?.text}
                </p>
            </div>
            <select
                id="idle-timeout"
                value={minutes ?? ''}
                disabled={state !== 'ready'}
                onChange={(e) => choose(e.target.value ? Number(e.target.value) : null)}
                className="h-11 min-w-40 cursor-pointer rounded-lg border border-zinc-400 bg-white px-3 text-[15px] text-zinc-900 disabled:cursor-default disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
            >
                <option value="">{timeoutLabel(null)}</option>
                {choices.sort((a, b) => a - b).map((choice) => (
                    <option key={choice} value={choice}>
                        {timeoutLabel(choice)}
                    </option>
                ))}
            </select>
        </div>
    )
}
