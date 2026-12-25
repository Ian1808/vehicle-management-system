"use client"

type ResponsiveTableProps = {
    isDark: boolean
    children: React.ReactNode
    minWidth?: string
    className?: string
}

export default function ResponsiveTable({ isDark, children, minWidth = 'min-w-[640px]', className = '' }: ResponsiveTableProps) {
    return (
        <div className={`rounded-xl border overflow-hidden ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-white border-zinc-200'} ${className}`}>
            <div className="overflow-x-auto">
                <table className={`w-full text-left border-collapse ${minWidth}`}>{children}</table>
            </div>
        </div>
    )
}
