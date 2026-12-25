"use client"

import { useState, useEffect, useMemo } from 'react'
import { createClient } from '@/utils/supabase/client'
import { useTheme } from '@/lib/theme'
import ConfirmModal from '@/components/ui/ConfirmModal'
import AccountSettingsModal, { type AccountSettingsPayload } from '@/components/ui/AccountSettingsModal'
import FrontDeskModule from '@/modules/FrontDeskModule'
import TechnicianModule from '@/modules/TechnicianModule'
import AdminModule from '@/modules/AdminModule'
import ManagerDashboardModule, { type ManagerView } from '@/modules/ManagerDashboardModule'
import ManagerActivityModule from '@/modules/ManagerActivityModule'
import ManagerPanelBanksModule from '@/modules/ManagerPanelBanksModule'
import { useIdleTimeout } from '@/hooks/useIdleTimeout'
import { idleState } from '@/lib/idleTimeout'
import { endSession, fetchIdleTimeout, logSignOut, readLastActivity, type SignOutAction } from '@/services/sessionService'
import Icon, { type IconName } from '@/components/ui/Icon'
import AppShell, { ShellNav } from '@/components/ui/AppShell'

type Role = 'admin' | 'manager' | 'front_desk' | 'technician'

const ROLE_MODULES: Record<string, string> = {
    admin: 'admin',
    manager: 'manager',
    front_desk: 'frontdesk',
    technician: 'technician',
}

const ALLOWED_TABS: Record<string, string[]> = {
    admin: ['admin'], // Admin works from the Admin page only; "Log in as" in Users lets them preview other modules
    manager: ['manager', 'vehicles', 'staff', 'settings', 'activity'],
    front_desk: ['frontdesk'],
    technician: ['technician'],
}

const TAB_META: Record<string, { label: string; icon: IconName }> = {
    admin: { label: 'Admin Hub', icon: 'shield' },
    manager: { label: 'Dashboard', icon: 'grid' },
    vehicles: { label: 'Vehicles', icon: 'car' },
    staff: { label: 'Staff', icon: 'users' },
    settings: { label: 'Panels and banks', icon: 'bank' },
    activity: { label: 'Activity', icon: 'clock' },
    frontdesk: { label: 'Vehicles', icon: 'car' },
    technician: { label: 'My jobs', icon: 'wrench' },
}

const MANAGER_VIEWS: Record<string, ManagerView> = { manager: 'dashboard', vehicles: 'vehicles', staff: 'staff' }

const ROLE_LABELS: Record<Role, string> = {
    admin: 'Administrator',
    manager: 'Manager',
    front_desk: 'Front desk',
    technician: 'Technician',
}

export default function MainDashboard() {
    const [role, setRole] = useState<Role | null>(null)
    const [state, setState] = useState<'loading' | 'ready' | 'denied'>('loading')
    const [tab, setTab] = useState<string>('')
    const { isDark, theme, setTheme } = useTheme()
    const [showSettingsModal, setShowSettingsModal] = useState(false)
    const [confirmSignOut, setConfirmSignOut] = useState(false)
    const [currentUserId, setCurrentUserId] = useState<string | null>(null)
    const [currentUserEmail, setCurrentUserEmail] = useState('')
    const [settingsUsername, setSettingsUsername] = useState('')
    const [settingsFullName, setSettingsFullName] = useState('')
    const [currentCompanyName, setCurrentCompanyName] = useState('')
    // Impersonation state: active + the name shown on the fixed "Viewing as" banner
    const [impersonation, setImpersonation] = useState<{ active: boolean; name: string }>({ active: false, name: '' })

    const supabase = useMemo(() => createClient(), [])

    useEffect(() => {
        let cancelled = false

        async function init() {
            try {
                const { data: { user }, error } = await supabase.auth.getUser()
                if (!user || error) {
                    window.location.replace('/login')
                    return
                }
                setCurrentUserId(user.id)
                setCurrentUserEmail(user.email || '')

                const [{ data: userData }, idleMinutes] = await Promise.all([
                    supabase
                        .from('users')
                        .select('role, full_name, username, company_id')
                        .eq('id', user.id)
                        .single(),
                    fetchIdleTimeout(supabase),
                ])

                // Closed the app and came back after the time was up.
                const lastActivity = readLastActivity()
                if (lastActivity && idleState(lastActivity, idleMinutes ?? null, Date.now()).kind === 'expired') {
                    await signOut('sign_out_idle')
                    return
                }

                const userRole = userData?.role as Role | undefined
                if (!userRole || !ALLOWED_TABS[userRole]) {
                    if (!cancelled) setState('denied')
                    return
                }

                setSettingsFullName(userData?.full_name || '')
                setSettingsUsername(userData?.username || '')
                if (userData?.company_id) {
                    const { data: company } = await supabase
                        .from('companies')
                        .select('name')
                        .eq('id', userData.company_id)
                        .maybeSingle()
                    setCurrentCompanyName(company?.name || '')
                }

                const params = new URLSearchParams(window.location.search)
                const requested = params.get('tab') || window.localStorage.getItem('vms-landing-module') || ''
                const allowed = ALLOWED_TABS[userRole]
                const initial = allowed.includes(requested) ? requested : ROLE_MODULES[userRole]

                if (!cancelled) {
                    setRole(userRole)
                    setTab(initial)
                    setState('ready')
                }
            } catch {
                if (!cancelled) setState('denied')
            }
        }

        init()
        return () => { cancelled = true }
    }, [supabase])

    useEffect(() => {
        const active = window.localStorage.getItem('vms_impersonating') === '1'
        if (!active) return
        // Browser-only store read once on mount — there is no server value to
        // derive this from, so it cannot be computed during render.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setImpersonation({ active: true, name: window.localStorage.getItem('vms_impersonating_user') || 'User' })
    }, [])

    const idleSecondsLeft = useIdleTimeout(supabase, state === 'ready', () => signOut('sign_out_idle'))

    function selectTab(next: string) {
        const url = new URL(window.location.href)
        // A vehicle left open belongs to the tab being left.
        if (next !== tab) url.searchParams.delete('vehicle')
        setTab(next)
        url.searchParams.set('tab', next)
        window.history.replaceState(null, '', url.pathname + url.search)
    }

    async function signOut(action: SignOutAction = 'sign_out') {
        window.localStorage.removeItem('vms_impersonating')
        window.localStorage.removeItem('vms_impersonating_user')
        window.localStorage.removeItem('vms_impersonate_backup')
        await endSession(supabase, action)
        window.location.replace(action === 'sign_out_idle' ? '/login?signed_out=idle' : '/login')
    }

    // Restore the admin session captured before impersonation; fall back to a
    // full sign-out if the backup is missing or its refresh token has expired.
    async function exitImpersonation() {
        await logSignOut(supabase, 'exit_login_as')
        let restored = false
        try {
            const raw = window.localStorage.getItem('vms_impersonate_backup')
            if (raw) {
                const backup = JSON.parse(raw)
                if (backup?.access_token && backup?.refresh_token) {
                    const { error } = await supabase.auth.setSession({
                        access_token: backup.access_token,
                        refresh_token: backup.refresh_token,
                    })
                    restored = !error
                }
            }
        } catch {
            // fall through to sign-out
        }
        window.localStorage.removeItem('vms_impersonating')
        window.localStorage.removeItem('vms_impersonating_user')
        window.localStorage.removeItem('vms_impersonate_backup')
        if (!restored) await supabase.auth.signOut()
        window.location.replace('/')
    }

    async function handleSettingsSave(payload: AccountSettingsPayload): Promise<{ ok: boolean; error?: string }> {
        if (!currentUserId) return { ok: false, error: 'Not authenticated.' }

        try {
            if (!payload.username.trim()) {
                return { ok: false, error: 'Username cannot be empty.' }
            }

            const { data: existingUsername } = await supabase
                .from('users')
                .select('id')
                .eq('username', payload.username)
                .neq('id', currentUserId)
                .maybeSingle()

            if (existingUsername) {
                return { ok: false, error: 'That username is already taken.' }
            }

            const { error: profileError } = await supabase
                .from('users')
                .update({ full_name: payload.fullName, username: payload.username })
                .eq('id', currentUserId)

            if (profileError) throw profileError

            setSettingsFullName(payload.fullName)
            setSettingsUsername(payload.username)
            return { ok: true }
        } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : 'Failed to update settings.' }
        }
    }

    if (state === 'loading') {
        return (
            <div className={`min-h-screen flex items-center justify-center bg-background text-foreground`}>
                <div className="text-center">
                    <div className="text-3xl mb-3"><Icon name="car" /></div>
                    <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">Loading your dashboard…</p>
                </div>
            </div>
        )
    }

    if (state === 'denied') {
        return (
            <div className={`min-h-screen flex items-center justify-center p-4 bg-background text-foreground`}>
                <div className={`max-w-md w-full rounded-xl border p-8 text-center ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-white border-zinc-200'}`}>
                    <div className="text-4xl mb-4"><Icon name="lock" /></div>
                    <h1 className="text-lg font-semibold mb-2">Access Restricted</h1>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-6">Your account does not have access to any dashboard module. Please contact an administrator.</p>
                    <button onClick={() => signOut()} className="w-full bg-brand-600 hover:bg-brand-500 text-white font-semibold px-4 py-2.5 rounded-lg text-[13px] cursor-pointer">Sign Out</button>
                </div>
            </div>
        )
    }

    const tabs = ALLOWED_TABS[role as string] || []

    return (
        <>
            {/* Shown above everything while an admin is logged in as another user */}
            {impersonation.active && (
                <div className="fixed inset-x-0 top-0 z-[60] flex h-7 items-center justify-between gap-2 bg-brand-700 px-4 text-[13px] font-medium text-white">
                    <span className="min-w-0 truncate"><Icon name="eye" /> Viewing as {impersonation.name}</span>
                    <button onClick={exitImpersonation} className="shrink-0 cursor-pointer font-semibold underline underline-offset-2">
                        Exit
                    </button>
                </div>
            )}

            <AppShell
                userName={settingsFullName || settingsUsername || currentUserEmail}
                userDetail={[role && ROLE_LABELS[role], currentCompanyName].filter(Boolean).join(', ')}
                isDark={isDark}
                onToggleTheme={() => setTheme(isDark ? 'light' : 'dark')}
                onOpenSettings={() => setShowSettingsModal(true)}
                onSignOut={() => setConfirmSignOut(true)}
                bannerOffset={impersonation.active}
            >
                {/* Admin fills the menu with its own sections. */}
                {tab !== 'admin' && (
                    <ShellNav
                        items={tabs.map((key) => ({ key, ...TAB_META[key] }))}
                        active={tab}
                        onSelect={selectTab}
                    />
                )}
                {tab === 'admin' && <AdminModule />}
                {tab in MANAGER_VIEWS && <ManagerDashboardModule key={tab} view={MANAGER_VIEWS[tab]} onNavigate={selectTab} />}
                {tab === 'settings' && <ManagerPanelBanksModule />}
                {tab === 'activity' && <ManagerActivityModule />}
                {tab === 'frontdesk' && <FrontDeskModule />}
                {tab === 'technician' && <TechnicianModule />}
            </AppShell>

            {showSettingsModal && (
                <AccountSettingsModal
                    isDark={isDark}
                    theme={theme}
                    setTheme={setTheme}
                    title="User Account Settings"
                    subtitle="Manage appearance, profile, and security credentials."
                    email={currentUserEmail}
                    username={settingsUsername}
                    fullName={settingsFullName}
                    accent="purple"
                    role={role || undefined}
                    companyName={role === 'admin' ? 'All Companies' : currentCompanyName || undefined}
                    showLandingModule={role !== 'admin'}
                    landingOptions={(role ? ALLOWED_TABS[role] : []).map(key => ({ value: key, label: TAB_META[key].label }))}
                    defaultLandingLabel={role ? TAB_META[ROLE_MODULES[role]].label : 'Manager Dashboard'}
                    onClose={() => setShowSettingsModal(false)}
                    onSave={handleSettingsSave}
                />
            )}

            {idleSecondsLeft !== null && (
                <div role="alertdialog" aria-labelledby="idle-title" className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4">
                    <div className="w-full max-w-sm rounded-xl bg-white p-6 text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100">
                        <h2 id="idle-title" className="text-lg font-semibold">Are you still there?</h2>
                        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                            You will be signed out in {idleSecondsLeft} {idleSecondsLeft === 1 ? 'second' : 'seconds'} because there has been no activity. Anything not saved will be lost.
                        </p>
                        {/* Any click or key press counts as activity and closes this. */}
                        <button type="button" className="mt-5 min-h-11 w-full cursor-pointer rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-500">
                            Stay signed in
                        </button>
                    </div>
                </div>
            )}

            {confirmSignOut && (
                <ConfirmModal
                    title="Confirm Sign Out"
                    message="Are you sure you want to sign out of the Vehicle Management System?"
                    confirmText="Sign Out"
                    confirmVariant="danger"
                    isDark={isDark}
                    onConfirm={() => signOut()}
                    onCancel={() => setConfirmSignOut(false)}
                />
            )}
        </>
    )
}
