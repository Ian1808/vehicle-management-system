"use client"

import Plate from '@/components/ui/Plate'
import { StageProgress } from '@/components/ui/StageProgress'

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

/** The vehicle list for every role: a table from tablet width up, tappable cards on phones. */
export default function VehicleTable<T extends VehicleRow>({
    vehicles,
    onOpen,
    showCompany = false,
    showFinance = true,
    actions,
}: VehicleTableProps<T>) {
    return (
        <>
            <div className="hidden overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-700 md:block">
                <table className="w-full border-collapse">
                    <thead className="border-b border-zinc-200 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800/60">
                        <tr>
                            <th scope="col" className={HEAD}>Plate</th>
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
                                className="cursor-pointer transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                            >
                                <th scope="row" className={`${CELL} text-left`}>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation()
                                            onOpen(v)
                                        }}
                                        className="cursor-pointer rounded-[5px]"
                                    >
                                        <Plate value={v.plate_number} />
                                    </button>
                                </th>
                                <td className={`${CELL} font-medium`}>{v.make_model_year || '—'}</td>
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

            <ul className="divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800 md:hidden">
                {vehicles.map((v) => (
                    <li key={v.id} className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => onOpen(v)}
                            className="grid min-w-0 flex-1 cursor-pointer gap-2.5 py-4 text-left"
                        >
                            <span className="flex items-center justify-between gap-3">
                                <Plate value={v.plate_number} size="md" />
                                {showFinance && (
                                    <span className="text-[15px] font-medium tabular-nums">{money(v.intake_cost)}</span>
                                )}
                            </span>
                            <span className="text-[15px] font-medium">{v.make_model_year || '—'}</span>
                            <span className="flex items-end justify-between gap-4">
                                <StageProgress status={v.status} />
                                {(showCompany || showFinance) && (
                                    <span className={`min-w-0 truncate ${SUB}`}>
                                        {showCompany ? v.companies?.name || 'None' : v.insurance_panel || 'No panel'}
                                    </span>
                                )}
                            </span>
                        </button>
                        {actions && <div className="flex flex-col gap-1.5">{actions(v)}</div>}
                    </li>
                ))}
            </ul>
        </>
    )
}
