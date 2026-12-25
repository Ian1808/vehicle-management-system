import { STATUS_ORDER, statusChipLabel } from '@/lib/vehicleFilters'

function stageIndex(status: string | null | undefined): number {
    return STATUS_ORDER.findIndex((key) => key === status)
}

/** Small stage name + six-step bar, for lists. */
export function StageProgress({ status }: { status: string }) {
    const current = stageIndex(status)
    return (
        <span className="block w-full max-w-36">
            <span className="block text-sm font-medium">{statusChipLabel(status)}</span>
            <span aria-hidden="true" className="mt-1.5 flex gap-[3px]">
                {STATUS_ORDER.map((key, i) => (
                    <span
                        key={key}
                        className={`h-[5px] flex-1 rounded-full ${i <= current ? 'bg-brand-600 dark:bg-brand-400' : 'bg-zinc-200 dark:bg-zinc-700'}`}
                    />
                ))}
            </span>
        </span>
    )
}

/** Full-width named steps, for the top of a vehicle page. */
export function StageStepper({ status }: { status: string }) {
    const current = stageIndex(status)
    return (
        <>
            <div className="sm:hidden">
                <div className="flex items-baseline justify-between text-sm">
                    <span className="font-semibold">{statusChipLabel(status)}</span>
                    {current >= 0 && (
                        <span className="text-zinc-500 dark:text-zinc-400">
                            Stage {current + 1} of {STATUS_ORDER.length}
                        </span>
                    )}
                </div>
                <div aria-hidden="true" className="mt-2 flex gap-1">
                    {STATUS_ORDER.map((key, i) => (
                        <span
                            key={key}
                            className={`h-1.5 flex-1 rounded-full ${i <= current ? 'bg-brand-600 dark:bg-brand-400' : 'bg-zinc-200 dark:bg-zinc-700'}`}
                        />
                    ))}
                </div>
            </div>
            <ol aria-label="Job stage" className="hidden gap-2 sm:flex">
                {STATUS_ORDER.map((key, i) => (
                    <li key={key} aria-current={i === current ? 'step' : undefined} className="flex-1">
                        <span
                            aria-hidden="true"
                            className={`block h-1.5 rounded-full ${i <= current ? 'bg-brand-600 dark:bg-brand-400' : 'bg-zinc-200 dark:bg-zinc-700'}`}
                        />
                        <span
                            className={`mt-2 block text-sm ${
                                i === current
                                    ? 'font-semibold'
                                    : i < current
                                      ? 'font-medium'
                                      : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                        >
                            {statusChipLabel(key)}
                        </span>
                    </li>
                ))}
            </ol>
        </>
    )
}
