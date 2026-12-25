const SIZES = {
    sm: 'text-sm px-2 py-1',
    md: 'text-base px-2.5 py-1',
    lg: 'text-2xl sm:text-3xl px-3.5 py-1.5',
} as const

/** A registration number, drawn like a Malaysian plate so it stands out in any list. */
export default function Plate({ value, size = 'sm' }: { value: string; size?: keyof typeof SIZES }) {
    return (
        <span
            className={`inline-block whitespace-nowrap rounded-[5px] bg-[#111315] font-bold leading-tight tracking-[0.04em] text-white dark:bg-black dark:ring-1 dark:ring-zinc-600 ${SIZES[size]}`}
        >
            {value}
        </span>
    )
}
