"use client"

import { createContext, useContext, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon, { type IconName } from '@/components/ui/Icon'

export type NavItem = {
    key: string
    label: string
    icon: IconName
    count?: number
}

type Slots = { side: HTMLElement | null; strip: HTMLElement | null }

const ShellSlots = createContext<Slots>({ side: null, strip: null })

type ShellNavProps = {
    items: NavItem[]
    active: string
    onSelect: (key: string) => void
    /** Optional control shown after the last item, such as "Customize". */
    footer?: React.ReactNode
}

/**
 * The main menu. It can be rendered from anywhere inside AppShell, so a module
 * that owns its own sections (Admin) keeps that state and still fills the shared
 * side menu on desktop and the scrolling strip under the header on smaller screens.
 */
export function ShellNav({ items, active, onSelect, footer }: ShellNavProps) {
    const { side, strip } = useContext(ShellSlots)
    return (
        <>
            {side &&
                createPortal(
                    <nav aria-label="Main" className="grid gap-1">
                        {items.map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                aria-current={item.key === active ? 'page' : undefined}
                                onClick={() => onSelect(item.key)}
                                className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-[15px] transition-colors ${
                                    item.key === active
                                        ? 'bg-zinc-200/80 font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-white'
                                        : 'font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/60'
                                }`}
                            >
                                <Icon name={item.icon} className="h-[18px] w-[18px]" />
                                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                                {item.count !== undefined && (
                                    <span className="text-[13px] font-normal tabular-nums text-zinc-500 dark:text-zinc-400">
                                        {item.count}
                                    </span>
                                )}
                            </button>
                        ))}
                        {footer}
                    </nav>,
                    side
                )}
            {strip &&
                items.length > 1 &&
                createPortal(
                    <nav
                        aria-label="Main"
                        className="no-scrollbar flex gap-5 overflow-x-auto border-t border-zinc-200 px-4 dark:border-zinc-800"
                    >
                        {items.map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                aria-current={item.key === active ? 'page' : undefined}
                                onClick={() => onSelect(item.key)}
                                className={`min-h-11 shrink-0 cursor-pointer whitespace-nowrap border-b-2 text-[15px] ${
                                    item.key === active
                                        ? 'border-brand-600 font-semibold dark:border-brand-400'
                                        : 'border-transparent text-zinc-600 dark:text-zinc-400'
                                }`}
                            >
                                {item.label}
                            </button>
                        ))}
                    </nav>,
                    strip
                )}
        </>
    )
}

type AppShellProps = {
    userName: string
    userDetail: string
    isDark: boolean
    onToggleTheme: () => void
    onOpenSettings: () => void
    onSignOut: () => void
    /** Leaves room for the "Viewing as" bar while an admin is logged in as someone else. */
    bannerOffset: boolean
    children: React.ReactNode
}

export default function AppShell({
    userName,
    userDetail,
    isDark,
    onToggleTheme,
    onOpenSettings,
    onSignOut,
    bannerOffset,
    children,
}: AppShellProps) {
    const [side, setSide] = useState<HTMLElement | null>(null)
    const [strip, setStrip] = useState<HTMLElement | null>(null)

    const actions = [
        { label: isDark ? 'Switch to day mode' : 'Switch to night mode', icon: isDark ? 'sun' : 'moon', run: onToggleTheme },
        { label: 'Account settings', icon: 'settings', run: onOpenSettings },
        { label: 'Sign out', icon: 'signOut', run: onSignOut },
    ] as const
    const actionButtons = actions.map((action) => (
        <button
            key={action.label}
            type="button"
            aria-label={action.label}
            title={action.label}
            onClick={action.run}
            className="grid h-11 w-11 cursor-pointer place-items-center rounded-lg text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
        >
            <Icon name={action.icon} className="h-5 w-5" />
        </button>
    ))
    const logo = (
        <span className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-white">
                <Icon name="car" className="h-5 w-5" />
            </span>
            <span className="truncate text-base font-bold">Vehicle MS</span>
        </span>
    )

    return (
        <ShellSlots.Provider value={{ side, strip }}>
            <div className={`min-h-screen bg-background text-foreground lg:flex ${bannerOffset ? 'pt-7' : ''}`}>
                <aside
                    className={`hidden shrink-0 flex-col border-r border-zinc-200 bg-zinc-50 px-3.5 py-5 dark:border-zinc-800 dark:bg-zinc-950 lg:sticky lg:flex lg:w-60 ${bannerOffset ? 'lg:top-7 lg:h-[calc(100vh-1.75rem)]' : 'lg:top-0 lg:h-screen'}`}
                >
                    <div className="px-2.5 pb-5">{logo}</div>
                    <div ref={setSide} className="min-h-0 flex-1 overflow-y-auto" />
                    <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
                        <div className="px-2.5 pb-1">
                            <p className="truncate text-sm font-semibold">{userName}</p>
                            <p className="truncate text-[13px] text-zinc-600 dark:text-zinc-400">{userDetail}</p>
                        </div>
                        <div className="flex">{actionButtons}</div>
                    </div>
                </aside>

                <header
                    className={`sticky z-40 border-b border-zinc-200 bg-background dark:border-zinc-800 lg:hidden ${bannerOffset ? 'top-7' : 'top-0'}`}
                >
                    <div className="flex items-center justify-between gap-2 py-1.5 pl-4 pr-2">
                        {logo}
                        <div className="flex shrink-0">{actionButtons}</div>
                    </div>
                    <div ref={setStrip} />
                </header>

                <div className="min-w-0 flex-1">{children}</div>
            </div>
        </ShellSlots.Provider>
    )
}
