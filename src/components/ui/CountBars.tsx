type CountBarsProps = {
    /** `color` is a background class; the brand accent is used when it is left out. */
    rows: { label: string; value: number; color?: string }[]
}

/** Labelled counts with a bar for comparison. */
export default function CountBars({ rows }: CountBarsProps) {
    const max = Math.max(1, ...rows.map((row) => row.value))
    return (
        <dl className="grid gap-3">
            {rows.map((row) => (
                <div key={row.label} className="grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[13rem_minmax(0,1fr)_2.5rem]">
                    <dt className="text-sm">{row.label}</dt>
                    <dd className="text-right text-[15px] font-semibold tabular-nums sm:order-last">{row.value}</dd>
                    <div aria-hidden="true" className="col-span-2 h-2.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800 sm:col-span-1">
                        <div className={`h-full rounded-full ${row.color ?? 'bg-brand-500 dark:bg-brand-400'}`} style={{ width: `${(row.value / max) * 100}%` }} />
                    </div>
                </div>
            ))}
        </dl>
    )
}
