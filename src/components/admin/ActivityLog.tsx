"use client"

import { useEffect, useMemo, useRef, useState } from 'react'
import EmptyState from '@/components/ui/EmptyState'
import Icon from '@/components/ui/Icon'
import SectionHeading from '@/components/ui/SectionHeading'
import {
    ACTIVITY_AREAS,
    describeActivity,
    describeActor,
    fieldLabel,
    formatValue,
    searchPattern,
    visibleChanges,
    type ActivityEntry,
} from '@/lib/activityLog'
import { createClient } from '@/utils/supabase/client'

const PAGE = 50
const OUTSIDE_APP = 'outside'

type Filters = { query: string; person: string; area: string; from: string; to: string }
const NO_FILTERS: Filters = { query: '', person: '', area: '', from: '', to: '' }

type ActivityLogProps = {
    isDark: boolean
    users: { id: string; full_name: string; username: string }[]
    companies: { id: string; name: string }[]
    subtitle?: string
}

/** Who changed what, and when. The database writes the entries; nothing here can edit them. */
export default function ActivityLog({
    isDark,
    users,
    companies,
    subtitle = 'Every change to vehicles, files, jobs, staff and settings. Entries cannot be edited or deleted.',
}: ActivityLogProps) {
    const supabase = useMemo(() => createClient(), [])
    const [filters, setFilters] = useState(NO_FILTERS)
    const latestFilters = useRef(filters)
    const [entries, setEntries] = useState<ActivityEntry[]>([])
    const [hasMore, setHasMore] = useState(false)
    const [state, setState] = useState<'loading' | 'ready' | 'error' | 'missing'>('loading')
    const [openId, setOpenId] = useState<number | null>(null)

    const names = useMemo(
        () =>
            Object.fromEntries([
                ...users.map((u) => [u.id, u.full_name || u.username]),
                ...companies.map((c) => [c.id, c.name]),
            ]) as Record<string, string>,
        [users, companies]
    )

    async function fetchPage(current: Filters, beforeId?: number) {
        let request = supabase.from('audit_log').select('*').order('id', { ascending: false }).limit(PAGE + 1)
        const pattern = searchPattern(current.query)
        const area = ACTIVITY_AREAS.find((a) => a.value === current.area)
        if (beforeId) request = request.lt('id', beforeId)
        if (pattern) request = request.ilike('label', pattern)
        if (area) request = request.in('table_name', area.tables)
        if (current.person === OUTSIDE_APP) request = request.eq('source', 'supabase')
        else if (current.person) request = request.or(`actor_id.eq.${current.person},impersonator_id.eq.${current.person}`)
        if (current.from) request = request.gte('happened_at', new Date(`${current.from}T00:00:00`).toISOString())
        if (current.to) request = request.lte('happened_at', new Date(`${current.to}T23:59:59.999`).toISOString())
        return request
    }

    function show(result: Awaited<ReturnType<typeof fetchPage>>, earlier: ActivityEntry[]) {
        if (result.error) {
            const missing = result.error.code === 'PGRST205' || result.error.code === '42P01'
            setState(missing ? 'missing' : 'error')
            return
        }
        const rows = result.data as ActivityEntry[]
        setEntries([...earlier, ...rows.slice(0, PAGE)])
        setHasMore(rows.length > PAGE)
        setState('ready')
    }

    useEffect(() => {
        let cancelled = false
        // Waits for a pause in typing before searching.
        const timer = setTimeout(async () => {
            const result = await fetchPage(filters)
            if (!cancelled) show(result, [])
        }, 250)
        return () => {
            cancelled = true
            clearTimeout(timer)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filters])

    async function showOlder() {
        setState('loading')
        const result = await fetchPage(filters, entries[entries.length - 1].id)
        // The filters may have changed while this was loading.
        if (latestFilters.current === filters) show(result, entries)
    }

    function change(next: Partial<Filters>) {
        const updated = { ...filters, ...next }
        latestFilters.current = updated
        setState('loading')
        setFilters(updated)
    }

    const field =
        'h-11 w-full rounded-lg border border-zinc-400 bg-white px-3 text-[15px] text-zinc-900 placeholder:text-zinc-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-400'
    const caption = 'mb-1 block text-[13px] font-medium text-zinc-600 dark:text-zinc-400'
    const filtered = Object.values(filters).some(Boolean)

    return (
        <div>
            <SectionHeading
                isDark={isDark}
                title="Activity"
                subtitle={subtitle}
            />

            <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-[2fr_1.5fr_1.5fr_1fr_1fr]">
                <label className="col-span-2 lg:col-span-1">
                    <span className={caption}>Plate or name</span>
                    <input
                        type="search"
                        value={filters.query}
                        onChange={(e) => change({ query: e.target.value })}
                        placeholder="Search"
                        className={field}
                    />
                </label>
                <label className="col-span-2 sm:col-span-1">
                    <span className={caption}>Changed by</span>
                    <select value={filters.person} onChange={(e) => change({ person: e.target.value })} className={field}>
                        <option value="">Anyone</option>
                        <option value={OUTSIDE_APP}>Directly in Supabase</option>
                        {users.map((u) => (
                            <option key={u.id} value={u.id}>
                                {u.full_name || u.username}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="col-span-2 sm:col-span-1">
                    <span className={caption}>Area</span>
                    <select value={filters.area} onChange={(e) => change({ area: e.target.value })} className={field}>
                        <option value="">Everything</option>
                        {ACTIVITY_AREAS.map((a) => (
                            <option key={a.value} value={a.value}>
                                {a.label}
                            </option>
                        ))}
                    </select>
                </label>
                <label>
                    <span className={caption}>From</span>
                    <input type="date" value={filters.from} onChange={(e) => change({ from: e.target.value })} className={field} />
                </label>
                <label>
                    <span className={caption}>To</span>
                    <input type="date" value={filters.to} onChange={(e) => change({ to: e.target.value })} className={field} />
                </label>
            </div>

            {filtered && (
                <button
                    type="button"
                    onClick={() => change(NO_FILTERS)}
                    className="mb-4 cursor-pointer text-sm font-medium text-brand-600 underline underline-offset-2 dark:text-brand-300"
                >
                    Clear filters
                </button>
            )}

            {state === 'missing' && (
                <EmptyState isDark={isDark} message="The activity log is not switched on yet. Run migrations/007_audit_log.sql in Supabase." />
            )}
            {state === 'error' && <EmptyState isDark={isDark} message="The activity log could not be loaded. Refresh the page to try again." />}
            {state === 'loading' && entries.length === 0 && <EmptyState isDark={isDark} message="Loading activity…" />}
            {state === 'ready' && entries.length === 0 && (
                <EmptyState isDark={isDark} message={filtered ? 'Nothing matches these filters.' : 'No activity recorded yet.'} />
            )}

            {(state === 'ready' || state === 'loading') && entries.length > 0 && (
                <>
                    <ul
                        aria-busy={state === 'loading'}
                        className={`divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 ${state === 'loading' ? 'opacity-60' : ''}`}
                    >
                        {entries.map((entry) => {
                            const actor = describeActor(entry)
                            const changes = visibleChanges(entry)
                            const open = openId === entry.id
                            return (
                                <li key={entry.id}>
                                    <button
                                        type="button"
                                        aria-expanded={changes.length ? open : undefined}
                                        disabled={!changes.length}
                                        onClick={() => setOpenId(open ? null : entry.id)}
                                        className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm enabled:cursor-pointer enabled:hover:bg-zinc-50 md:grid-cols-[11rem_12rem_1fr_auto] dark:enabled:hover:bg-zinc-900"
                                    >
                                        <span className="order-3 text-[13px] text-zinc-600 md:order-none dark:text-zinc-400">
                                            {new Date(entry.happened_at).toLocaleString()}
                                        </span>
                                        <span className="order-4 col-span-2 md:order-none md:col-span-1">
                                            <span
                                                className={`font-medium ${actor.unusual ? 'rounded-md bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : 'text-zinc-900 dark:text-zinc-100'}`}
                                            >
                                                {actor.name}
                                            </span>
                                            {actor.detail && (
                                                <span className="ml-2 text-[13px] text-zinc-600 md:ml-0 md:block dark:text-zinc-400">{actor.detail}</span>
                                            )}
                                        </span>
                                        <span className="order-1 min-w-0 text-zinc-800 md:order-none dark:text-zinc-200">
                                            {entry.label && (
                                                <span className="mr-2 font-semibold text-brand-700 dark:text-brand-300">{entry.label}</span>
                                            )}
                                            {describeActivity(entry)}
                                        </span>
                                        <span className="order-2 w-4 text-zinc-500 md:order-none dark:text-zinc-400">
                                            {changes.length > 0 && (
                                                <Icon name="arrowRight" className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`} />
                                            )}
                                        </span>
                                    </button>
                                    {open && (
                                        <dl className="grid gap-x-6 gap-y-2 border-t border-zinc-200 bg-zinc-50 px-4 py-3 text-sm sm:grid-cols-[12rem_1fr] dark:border-zinc-800 dark:bg-zinc-900">
                                            {changes.map(([name, value]) => (
                                                <div key={name} className="contents">
                                                    <dt className="text-zinc-600 dark:text-zinc-400">{fieldLabel(name)}</dt>
                                                    <dd className="min-w-0 break-words text-zinc-900 dark:text-zinc-100">
                                                        {'old' in value && 'new' in value ? (
                                                            <>
                                                                <span className="text-zinc-600 line-through dark:text-zinc-400">{formatValue(name, value.old, names)}</span>
                                                                <span className="sr-only"> changed to </span>
                                                                <Icon name="arrowRight" className="mx-2 h-3.5 w-3.5" />
                                                                <span className="font-medium">{formatValue(name, value.new, names)}</span>
                                                            </>
                                                        ) : (
                                                            formatValue(name, value.new ?? value.old, names)
                                                        )}
                                                    </dd>
                                                </div>
                                            ))}
                                        </dl>
                                    )}
                                </li>
                            )
                        })}
                    </ul>
                    {hasMore && (
                        <button
                            type="button"
                            onClick={showOlder}
                            disabled={state === 'loading'}
                            className="mt-4 h-11 w-full cursor-pointer rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                        >
                            Show older activity
                        </button>
                    )}
                </>
            )}
        </div>
    )
}
