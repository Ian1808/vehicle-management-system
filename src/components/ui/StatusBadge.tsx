import { stageColor } from '@/lib/stageColors'
import { STATUS_LABELS } from '@/lib/vehicleFilters'

type StatusBadgeProps = {
    status: string
    className?: string
}

export default function StatusBadge({ status, className = '' }: StatusBadgeProps) {
    return (
        <span
            className={`inline-block whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] font-medium ${stageColor(status).soft} ${className}`}
        >
            {STATUS_LABELS[status] || status.replace(/_/g, ' ')}
        </span>
    )
}
