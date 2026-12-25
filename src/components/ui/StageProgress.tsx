import { stageColor } from '@/lib/stageColors'
import { SCRAPPED, STATUS_ORDER, statusLabel } from '@/lib/vehicleFilters'

function stageIndex(status: string | null | undefined): number {
    return STATUS_ORDER.findIndex((key) => key === status)
}

/** Small stage name + six-step bar, for lists. */
export function StageProgress({ status }: { status: string }) {
    const current = stageIndex(status)
    const color = stageColor(status)
    return (
        <span className="block w-full max-w-36">
            <span className={`inline-block rounded-md px-2 py-0.5 text-[13px] font-semibold ${color.soft}`}>{statusLabel(status)}</span>
            {status !== SCRAPPED && (
                <span aria-hidden="true" className="mt-1.5 flex gap-[3px]">
                    {STATUS_ORDER.map((key, i) => (
                        <span
                            key={key}
                            className={`h-[5px] flex-1 rounded-full ${i <= current ? color.solid : 'bg-zinc-900/10 dark:bg-white/15'}`}
                        />
                    ))}
                </span>
            )}
        </span>
    )
}

/** Full-width named steps, for the top of a vehicle page. */
export function StageStepper({ status }: { status: string }) {
    const current = stageIndex(status)
    const color = stageColor(status)
    // A scrapped vehicle has left the repair stages, so the steps would mislead.
    if (status === SCRAPPED) return <p className={`inline-block rounded-md px-2.5 py-1 text-sm font-semibold ${color.soft}`}>{statusLabel(status)}</p>
    return (
        <>
            <div className="sm:hidden">
                <div className="flex items-baseline justify-between text-sm">
                    <span className="font-semibold">{statusLabel(status)}</span>
                    {current >= 0 && (
                        <span className="text-zinc-600 dark:text-zinc-400">
                            Stage {current + 1} of {STATUS_ORDER.length}
                        </span>
                    )}
                </div>
                <div aria-hidden="true" className="mt-2 flex gap-1">
                    {STATUS_ORDER.map((key, i) => (
                        <span
                            key={key}
                            className={`h-2 flex-1 rounded-full ${i <= current ? color.solid : 'bg-zinc-900/10 dark:bg-white/15'}`}
                        />
                    ))}
                </div>
            </div>
            <ol aria-label="Job stage" className="hidden gap-2 sm:flex">
                {STATUS_ORDER.map((key, i) => (
                    <li key={key} aria-current={i === current ? 'step' : undefined} className="flex-1">
                        <span
                            aria-hidden="true"
                            className={`block h-2 rounded-full ${i <= current ? color.solid : 'bg-zinc-900/10 dark:bg-white/15'}`}
                        />
                        <span
                            className={`mt-2 block text-sm ${
                                i === current
                                    ? 'font-semibold'
                                    : i < current
                                      ? 'font-medium'
                                      : 'text-zinc-600 dark:text-zinc-400'
                            }`}
                        >
                            {statusLabel(key)}
                        </span>
                    </li>
                ))}
            </ol>
        </>
    )
}

/** Header of a vehicle page: identity on top, stage steps below, tinted with the stage's colour. */
export function StagePanel({ status, children }: { status: string; children: React.ReactNode }) {
    return (
        <section className={`rounded-2xl border p-4 sm:p-6 ${stageColor(status).panel}`}>
            {children}
            <div className="mt-5 sm:mt-6">
                <StageStepper status={status} />
            </div>
        </section>
    )
}
