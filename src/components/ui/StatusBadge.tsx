import { STATUS_LABELS } from '@/lib/vehicleFilters'

type StatusBadgeProps = {
    status: string
    className?: string
}

const STATUS_STYLES: Record<string, string> = {
    pending_before_photos: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300',
    in_repair: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300',
    pending_after_photos: 'bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300',
    completed: 'bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-300',
    road_ready: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
}

export default function StatusBadge({ status, className = '' }: StatusBadgeProps) {
    return (
        <span
            className={`inline-block whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] font-medium ${STATUS_STYLES[status] || 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'} ${className}`}
        >
            {STATUS_LABELS[status] || status.replace(/_/g, ' ')}
        </span>
    )
}
