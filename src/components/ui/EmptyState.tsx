"use client"

type EmptyStateProps = {
    isDark: boolean
    message: string
    className?: string
}

export default function EmptyState({ isDark, message, className = '' }: EmptyStateProps) {
    return (
        <div className={`p-16 text-center rounded-xl border ${isDark ? 'bg-zinc-950 border-zinc-800 text-zinc-400' : 'bg-white border-zinc-200 text-zinc-600'} ${className}`}>
            {message}
        </div>
    )
}
