const PATHS = {
    alert: 'M12 4 3 19h18L12 4ZM12 10v4M12 16.6v.1',
    arrowRight: 'M5 12h14M13 6l6 6-6 6',
    back: 'm15 5-7 7 7 7',
    bank: 'm3 10 9-6 9 6H3ZM5 10v8M10 10v8M14 10v8M19 10v8M3 20h18',
    bolt: 'M13 3 5 14h6l-1 7 8-11h-6l1-7Z',
    building: 'M5 21V4h10v17M15 9h4v12M3 21h18M8 8h4M8 12h4M8 16h4',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4V8ZM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z',
    car: 'M3 13l2-6h14l2 6v5H3v-5ZM6 18v2M18 18v2M3 13h18M7 15.5h.01M17 15.5h.01',
    chart: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6',
    check: 'm5 12 5 5 9-11',
    clipboard: 'M8 5H5v16h14V5h-3M8 3h8v4H8V3ZM9 12h6M9 16h4',
    clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v4l3 2',
    close: 'M6 6l12 12M18 6 6 18',
    crown: 'M4 8l4 4 4-7 4 7 4-4-2 11H6L4 8Z',
    doc: 'M6 3h8l4 4v14H6V3ZM14 3v4h4M9 13h6M9 17h6',
    edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
    eyeOff: 'M3 3l18 18M10 5.2A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.6M6 7.5A16 16 0 0 0 2 12s4 7 10 7c1.6 0 3-.4 4.200-1',
    flag: 'M5 21V4h13l-3 4 3 4H5',
    grid: 'M4 4h7v7H4V4ZM13 4h7v7h-7V4ZM4 13h7v7H4v-7ZM13 13h7v7h-7v-7Z',
    help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.4-1 .8-1 1.700M12 16.600v.1',
    key: 'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM11 12l8-8M16 7l3 3',
    lock: 'M6 11h12v9H6v-9ZM8 11V8a4 4 0 0 1 8 0v3',
    mail: 'M3 6h18v12H3V6ZM3 7l9 6 9-6',
    moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z',
    plus: 'M12 5v14M5 12h14',
    refresh: 'M20 11a8 8 0 0 0-14-4L4 9M4 5v4h4M4 13a8 8 0 0 0 14 4l2-2M20 19v-4h-4',
    save: 'M5 4h11l3 3v13H5V4ZM8 4v5h7V4M8 20v-6h8v6',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l5 5',
    settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
    shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6l8-3Z',
    signOut: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500 19 19M5 19l1.500-1.500M17.500 6.500 19 5',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
    upload: 'M12 16V5M7 10l5-5 5 5M4 19h16',
    users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 0 1 0 7M18 15c3 .6 4 3 4 6',
    wrench: 'M14 6a4 4 0 0 1 5-3l-2 3 1 1 3-2a4 4 0 0 1-5 5l-8 8a2 2 0 0 1-3-3l8-8a4 4 0 0 1 1-1Z',
} as const

export type IconName = keyof typeof PATHS

type IconProps = {
    name: IconName
    /** Sized relative to the text beside it unless a size class is given. */
    className?: string
}

/** Decorative line icon. The button or label around it must carry the words. */
export default function Icon({ name, className = 'h-[1.2em] w-[1.2em]' }: IconProps) {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`inline-block shrink-0 align-[-0.22em] ${className}`}
        >
            <path d={PATHS[name]} />
        </svg>
    )
}
