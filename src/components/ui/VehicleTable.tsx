"use client"

import Icon from '@/components/ui/Icon'
import Plate from '@/components/ui/Plate'
import { StageProgress } from '@/components/ui/StageProgress'
import { fileSrc } from '@/lib/fileAccess'
import { useCoverPhotos } from '@/lib/useCoverPhotos'

export type VehicleRow = {
    id: string
    plate_number: string
    make_model_year?: string | null
    insurance_panel?: string | null
    bank_name?: string | null
    status: string
    intake_cost?: number | null
    companies?: { name?: string | null } | null
}

type VehicleTableProps<T extends VehicleRow> = {
    vehicles: T[]
    onOpen: (vehicle: T) => void
    /** Admin sees every company, so the list has to say which one a vehicle belongs to. */
    showCompany?: boolean
    /** Technicians work from plate, model and stage; costs and finance are not theirs to see. */
    showFinance?: boolean
    /** Extra buttons at the end of a row, such as edit or delete. */
    actions?: (vehicle: T) => React.ReactNode
}

const HEAD = 'px-4 py-3 text-left text-[13px] font-medium text-zinc-600 dark:text-zinc-400'
const CELL = 'px-4 py-3 align-middle text-sm'
const SUB = 'text-[13px] text-zinc-600 dark:text-zinc-400'

function money(value: number | null | undefined): string {
    return `RM ${Number(value || 0).toLocaleString()}`
}

function CoverPhoto({ url, className }: { url?: string; className: string }) {
    return (
        <span className={`grid shrink-0 place-items-center overflow-hidden rounded-lg bg-brand-100 text-brand-400 dark:bg-zinc-800 dark:text-zinc-500 ${className}`}>
            {url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fileSrc(url, 320)} alt="" loading="lazy" className="h-full w-full object-cover" />
            ) : (
                <Icon name="car" className="h-7 w-7" />
            )}
        </span>
    )
}

/** The vehicle list for every role: a table from tablet width up, tappable cards on phones. */
export default function VehicleTable<T extends VehicleRow>({
    vehicles,
    onOpen,
    showCompany = false,
    showFinance = true,
    actions,
}: VehicleTableProps<T>) {
    const covers = useCoverPhotos(vehicles.map((v) => v.id))
    return (
        <>
            <div className="hidden overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900 md:block">
                <table className="w-full border-collapse">
                    <thead className="border-b border-zinc-200 bg-brand-50 dark:border-zinc-700 dark:bg-zinc-800/60">
                        <tr>
                            <th scope="col" className={HEAD}><span className="sr-only">Photo</span></th>
                            <th scope="col" className={HEAD}>Vehicle</th>
                            <th scope="col" className={HEAD}>Stage</th>
                            {showCompany && <th scope="col" className={HEAD}>Company</th>}
                            {showFinance && <th scope="col" className={HEAD}>Panel and bank</th>}
                            {showFinance && <th scope="col" className={`${HEAD} text-right`}>Intake cost</th>}
                            {actions && <th scope="col" className={HEAD}><span className="sr-only">Actions</span></th>}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                        {vehicles.map((v) => (
                            <tr
                                key={v.id}
                                onClick={() => onOpen(v)}
                                className="cursor-pointer transition-colors hover:bg-brand-50/60 dark:hover:bg-zinc-800/50"
                            >
                                <td className="w-32 py-2.5 pl-3 pr-1">
                                    <CoverPhoto url={covers[v.id]} className="h-20 w-28" />
                                </td>
                                <th scope="row" className={`${CELL} text-left`}>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation()
                                            onOpen(v)
                                        }}
                                        className="cursor-pointer rounded-[5px]"
                                    >
                                        <Plate value={v.plate_number} size="md" />
                                    </button>
                                    <span className="mt-2 block font-medium">{v.make_model_year || '—'}</span>
                                </th>
                                <td className={CELL}>
                                    <div className="w-36">
                                        <StageProgress status={v.status} />
                                    </div>
                                </td>
                                {showCompany && <td className={CELL}>{v.companies?.name || 'None'}</td>}
                                {showFinance && (
                                    <td className={CELL}>
                                        {v.insurance_panel || 'No panel'}
                                        <span className={`block ${SUB}`}>{v.bank_name || 'No bank'}</span>
                                    </td>
                                )}
                                {showFinance && (
                                    <td className={`${CELL} whitespace-nowrap text-right font-medium tabular-nums`}>
                                        {money(v.intake_cost)}
                                    </td>
                                )}
                                {actions && (
                                    <td className={CELL} onClick={(e) => e.stopPropagation()}>
                                        <div className="flex justify-end gap-1.5">{actions(v)}</div>
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <ul className="grid gap-3 md:hidden">
                {vehicles.map((v) => (
                    <li key={v.id} className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 dark:border-zinc-700 dark:bg-zinc-900">
                        <button
                            type="button"
                            onClick={() => onOpen(v)}
                            className="flex min-w-0 flex-1 cursor-pointer gap-3.5 py-3 text-left"
                        >
                            <CoverPhoto url={covers[v.id]} className="h-28 w-28" />
                            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                                <span className="flex items-center justify-between gap-2">
                                    <Plate value={v.plate_number} size="md" />
                                    {showFinance && <span className="text-sm font-medium tabular-nums">{money(v.intake_cost)}</span>}
                                </span>
                                <span className="text-[15px] font-medium leading-snug">{v.make_model_year || '—'}</span>
                                {(showCompany || showFinance) && (
                                    <span className={`truncate ${SUB}`}>
                                        {showCompany ? v.companies?.name || 'None' : v.insurance_panel || 'No panel'}
                                    </span>
                                )}
                                <StageProgress status={v.status} />
                            </span>
                        </button>
                        {actions && <div className="flex flex-col gap-1.5">{actions(v)}</div>}
                    </li>
                ))}
            </ul>
        </>
    )
}
