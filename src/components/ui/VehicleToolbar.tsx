"use client"

import Icon from '@/components/ui/Icon'
import { stageColor } from '@/lib/stageColors'
import {
    activeFilterCount,
    DEFAULT_VEHICLE_FILTERS,
    SORT_OPTIONS,
    statusChipLabel,
    statusOptionsFor,
    type FilterableVehicle,
    type SortKey,
    type VehicleFilters,
} from '@/lib/vehicleFilters'

type VehicleToolbarProps = {
    vehicles: FilterableVehicle[]
    query: string
    onQueryChange: (value: string) => void
    filters: VehicleFilters
    onFiltersChange: (next: VehicleFilters) => void
    shown: number
    total: number
    placeholder?: string
}

/** Stage counts that double as filters, plus search and sort. Used above every vehicle list. */
export default function VehicleToolbar({
    vehicles,
    query,
    onQueryChange,
    filters,
    onFiltersChange,
    shown,
    total,
    placeholder = 'Search plate, model, VIN, panel…',
}: VehicleToolbarProps) {
    const tiles = [
        { key: 'all', label: 'All vehicles', count: total },
        ...statusOptionsFor(vehicles).map((status) => ({
            key: status,
            label: statusChipLabel(status),
            count: vehicles.filter((v) => v.status === status).length,
        })),
    ]
    const field =
        'h-11 rounded-lg border border-zinc-400 bg-white text-[15px] text-zinc-900 placeholder:text-zinc-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-400'

    return (
        <div className="mb-5 space-y-3">
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:px-0">
                {tiles.map((tile) => {
                    const on = filters.status === tile.key
                    return (
                        <button
                            key={tile.key}
                            type="button"
                            aria-pressed={on}
                            onClick={() => onFiltersChange({ ...filters, status: tile.key })}
                            className={`min-w-28 flex-1 cursor-pointer whitespace-nowrap rounded-[10px] border px-3.5 py-2.5 text-left transition-colors ${
                                on
                                    ? 'border-brand-600 bg-brand-600 text-white'
                                    : 'border-zinc-200 bg-white hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-500'
                            }`}
                        >
                            <span className="flex items-center justify-between text-[22px] font-semibold leading-tight">
                                {tile.count}
                                {tile.key !== 'all' && (
                                    <span
                                        aria-hidden="true"
                                        className={`h-2.5 w-2.5 rounded-full ${stageColor(tile.key).solid} ${on ? 'ring-2 ring-white' : ''}`}
                                    />
                                )}
                            </span>
                            <span
                                className={`text-[13px] ${on ? 'text-brand-100' : 'text-zinc-600 dark:text-zinc-400'}`}
                            >
                                {tile.label}
                            </span>
                        </button>
                    )
                })}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                <div className="relative min-w-0 flex-[1_1_240px] sm:max-w-md">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400">
                        <Icon name="search" className="h-[18px] w-[18px]" />
                    </span>
                    <input
                        type="text"
                        role="searchbox"
                        aria-label="Search vehicles"
                        value={query}
                        onChange={(event) => onQueryChange(event.target.value)}
                        placeholder={placeholder}
                        className={`${field} w-full pl-10 pr-11`}
                    />
                    {query.length > 0 && (
                        <button
                            type="button"
                            onClick={() => onQueryChange('')}
                            aria-label="Clear search"
                            className="absolute right-0 top-0 grid h-11 w-11 cursor-pointer place-items-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                        >
                            <Icon name="close" className="h-4 w-4" />
                        </button>
                    )}
                </div>
                <select
                    aria-label="Sort vehicles"
                    value={filters.sort}
                    onChange={(e) => onFiltersChange({ ...filters, sort: e.target.value as SortKey })}
                    className={`${field} min-w-0 flex-[1_1_150px] cursor-pointer px-3 sm:flex-none`}
                >
                    {SORT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 sm:ml-auto">
                    Showing {shown} of {total}
                    {activeFilterCount(filters) > 0 && (
                        <button
                            type="button"
                            onClick={() => onFiltersChange(DEFAULT_VEHICLE_FILTERS)}
                            className="ml-3 cursor-pointer font-medium text-brand-600 underline underline-offset-2 dark:text-brand-300"
                        >
                            Reset
                        </button>
                    )}
                </p>
            </div>
        </div>
    )
}
