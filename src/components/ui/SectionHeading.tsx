"use client"

type SectionHeadingProps = {
    isDark: boolean
    title: string
    subtitle?: string
    right?: React.ReactNode
    className?: string
}

export default function SectionHeading({ isDark, title, subtitle, right, className = '' }: SectionHeadingProps) {
    return (
        <div className={`flex flex-wrap items-start justify-between gap-3 mb-6 ${className}`}>
            <div className="min-w-0 flex-1 basis-40">
                <h2 className={`text-2xl sm:text-[28px] font-semibold tracking-tight ${isDark ? 'text-white' : 'text-zinc-900'}`}>{title}</h2>
                {subtitle && <p className={`text-sm mt-1 max-w-2xl ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>{subtitle}</p>}
            </div>
            {right && <div className="max-w-full">{right}</div>}
        </div>
    )
}
