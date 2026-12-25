"use client"

import { useState, useEffect, useMemo } from 'react'
import { createClient } from '@/utils/supabase/client'
import { useTheme } from '@/lib/theme'
import Toast from '@/components/ui/Toast'
import ConfirmModal from '@/components/ui/ConfirmModal'
import Card from '@/components/ui/Card'
import SectionHeading from '@/components/ui/SectionHeading'
import EmptyState from '@/components/ui/EmptyState'
import ResponsiveTable from '@/components/ui/ResponsiveTable'
import StaffUserModal, { type StaffUserPayload } from '@/components/admin/StaffUserModal'
import StaffEditModal, { type StaffEditPayload } from '@/components/admin/StaffEditModal'
import Icon from '@/components/ui/Icon'

type Toast = { message: string; type: 'success' | 'error' } | null
type Confirm = {
    title: string
    message: string
    confirmText: string
    confirmVariant: 'danger' | 'success'
    onConfirm: () => void
} | null

type CompanyStaff = {
    id: string
    username: string
    email?: string
    full_name: string
    role: string
    is_suspended?: boolean
    last_login?: string
    created_at?: string
    technician_type?: string | null
    specialty?: string | null
}

export default function ManagerStaffModule({ embedded = false }: { embedded?: boolean }) {
    const { isDark } = useTheme()
    const [loading, setLoading] = useState(true)
    const [toast, setToast] = useState<Toast>(null)
    const [confirmModal, setConfirmModal] = useState<Confirm>(null)
    const [staff, setStaff] = useState<CompanyStaff[]>([])
    const [companyName, setCompanyName] = useState('')
    const [companyId, setCompanyId] = useState<string | null>(null)
    const [showUserModal, setShowUserModal] = useState(false)
    const [editingUser, setEditingUser] = useState<CompanyStaff | null>(null)

    const supabase = useMemo(() => createClient(), [])

    function showToast(message: string, type: 'success' | 'error') {
        setToast({ message, type })
        setTimeout(() => setToast(null), 4000)
    }

    useEffect(() => {
        async function init() {
            try {
                const { data: { user }, error: authError } = await supabase.auth.getUser()
                if (!user || authError) {
                    window.location.href = '/login'
                    return
                }

                const { data: userData } = await supabase
                    .from('users')
                    .select('role, company_id')
                    .eq('id', user.id)
                    .single()

                if (!userData || (userData.role !== 'manager' && userData.role !== 'admin')) {
                    showToast('Access Denied: Managers and Admins only.', 'error')
                    setTimeout(() => { window.location.href = '/' }, 1500)
                    return
                }

                setCompanyId(userData.company_id || null)

                if (userData.company_id) {
                    const { data: company } = await supabase
                        .from('companies')
                        .select('name')
                        .eq('id', userData.company_id)
                        .single()
                    setCompanyName(company?.name || '')
                }

                await fetchStaff(userData.company_id || null)
            } catch (err: unknown) {
                showToast(err instanceof Error ? err.message : 'Initialization failed', 'error')
            } finally {
                setLoading(false)
            }
        }
        init()
    }, [supabase])

    async function fetchStaff(scopeCompanyId: string | null) {
        if (!scopeCompanyId) {
            setStaff([])
            return
        }
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .eq('company_id', scopeCompanyId)
            .in('role', ['front_desk', 'technician'])
            .order('full_name', { ascending: true })

        if (error) showToast(error.message, 'error')
        else setStaff(data || [])
    }

    async function handleCreateStaffUser(payload: StaffUserPayload): Promise<boolean> {
        if (!payload.username.trim() || !payload.email.trim() || !payload.password.trim() || !payload.fullName.trim()) return false

        try {
            // Server route: the browser must never call supabase.auth.signUp() here —
            // that would replace the manager's own session with the new staff member's.
            const res = await fetch('/api/admin/users', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fullName: payload.fullName,
                    username: payload.username,
                    email: payload.email,
                    password: payload.password,
                    role: payload.role,
                    companyId: companyId,
                    technicianType: payload.technicianType,
                    specialty: payload.specialty,
                }),
            })
            const body = await res.json().catch(() => ({} as Record<string, unknown>))

            if (!res.ok) {
                showToast(String(body.message || 'Failed to create staff account.'), 'error')
                return false
            }

            showToast('Staff member registered to your company successfully!', 'success')
            await fetchStaff(companyId)
            return true
        } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Failed to create staff account.', 'error')
            return false
        }
    }

    async function handleToggleSuspendUser(userId: string, currentStatus: boolean, name: string) {
        const newStatus = !currentStatus
        setConfirmModal({
            title: newStatus ? 'Confirm Account Suspension' : 'Confirm Account Reactivation',
            message: `Are you sure you want to ${newStatus ? 'suspend' : 'reactivate'} staff account "${name}"?`,
            confirmText: newStatus ? 'Suspend Account' : 'Reactivate Account',
            confirmVariant: newStatus ? 'danger' : 'success',
            onConfirm: async () => {
                setConfirmModal(null)
                const { error } = await supabase
                    .from('users')
                    .update({ is_suspended: newStatus })
                    .eq('id', userId)

                if (error) {
                    showToast('Error updating account status: ' + error.message, 'error')
                } else {
                    showToast(`Staff account successfully ${newStatus ? 'suspended' : 'reactivated'}.`, 'success')
                    await fetchStaff(companyId)
                }
            }
        })
    }

    async function handleDeleteUser(userId: string, name: string) {
        setConfirmModal({
            title: 'Confirm Account Removal',
            message: `Are you sure you want to remove staff account "${name}" from your company? This action cannot be undone.`,
            confirmText: 'Remove Staff',
            confirmVariant: 'danger',
            onConfirm: async () => {
                setConfirmModal(null)
                // Server route also deletes the login account, so the email can be reused.
                try {
                    const res = await fetch('/api/admin/users', {
                        method: 'DELETE',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ userId }),
                    })
                    const body = await res.json().catch(() => ({} as Record<string, unknown>))
                    if (!res.ok) {
                        showToast('Error removing user: ' + String(body.message || res.statusText), 'error')
                        return
                    }
                    showToast('Staff account removed successfully.', 'success')
                    await fetchStaff(companyId)
                } catch (err: unknown) {
                    showToast('Error removing user: ' + (err instanceof Error ? err.message : 'unknown error'), 'error')
                }
            }
        })
    }

    async function handleEditStaffUser(payload: StaffEditPayload): Promise<{ ok: boolean; error?: string }> {
        const updatePayload: Record<string, unknown> = {
            full_name: payload.fullName,
            username: payload.username,
            role: payload.role,
            technician_type: payload.role === 'technician' ? (payload.technicianType || 'inhouse') : null,
            specialty: payload.role === 'technician' && payload.technicianType === 'third_party' ? (payload.specialty || null) : null,
        }
        const { error } = await supabase
            .from('users')
            .update(updatePayload)
            .eq('id', editingUser?.id)

        if (error) return { ok: false, error: error.message }

        showToast('Staff account updated successfully!', 'success')
        await fetchStaff(companyId)
        setEditingUser(null)
        return { ok: true }
    }


    return (
        <div className={`min-h-screen ${embedded ? '' : 'pb-24 lg:pb-16 '}relative selection:bg-brand-500 selection:text-white ${isDark ? 'bg-zinc-900 text-zinc-100' : 'bg-white text-zinc-900'}`}>
            {toast && <Toast message={toast.message} type={toast.type} isDark={isDark} />}

            {confirmModal && (
                <ConfirmModal
                    title={confirmModal.title}
                    message={confirmModal.message}
                    confirmText={confirmModal.confirmText}
                    confirmVariant={confirmModal.confirmVariant}
                    onConfirm={confirmModal.onConfirm}
                    onCancel={() => setConfirmModal(null)}
                    isDark={isDark}
                />
            )}

            {showUserModal && (
                <StaffUserModal
                    isDark={isDark}
                    title="Register Company Staff"
                    subtitle="Create front desk or technician credentials under your company."
                    submitLabel="Create Staff Account"
                    companies={[{ id: companyId || '', name: companyName || 'My Company' }]}
                    fixedCompanyId={companyId}
                    allowRoles={['front_desk', 'technician']}
                    onSubmit={handleCreateStaffUser}
                    onClose={() => setShowUserModal(false)}
                />
            )}

            {editingUser && (
                <StaffEditModal
                    isDark={isDark}
                    user={editingUser}
                    title="Edit Staff Account"
                    subtitle="Update details, role, and credentials for this staff member."
                    allowRoles={['front_desk', 'technician']}
                    onSubmit={handleEditStaffUser}
                    onClose={() => setEditingUser(null)}
                />
            )}

            <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
                <SectionHeading
                    isDark={isDark}
                    title="Staff"
                    subtitle={`${companyName || 'My Company'}${companyId && !loading ? `, ${staff.length} ${staff.length === 1 ? 'account' : 'accounts'}` : ''}`}
                    right={companyId ? (
                        <button
                            type="button"
                            onClick={() => setShowUserModal(true)}
                            className="min-h-11 cursor-pointer rounded-[10px] bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-500"
                        >
                            + Add staff
                        </button>
                    ) : undefined}
                />

                {!companyId ? (
                    <Card isDark={isDark} className="p-8">
                        <EmptyState isDark={isDark} message="Your account is not assigned to a company yet. Ask an administrator to assign your company." />
                    </Card>
                ) : (
                    <>
                        {loading ? (
                            <EmptyState isDark={isDark} message="Loading staff list..." />
                        ) : staff.length === 0 ? (
                            <EmptyState isDark={isDark} message="No front desk or technician accounts under your company yet." />
                        ) : (
                            <>
                                <div className="hidden md:block">
                                    <ResponsiveTable isDark={isDark} minWidth="min-w-[760px]">
                                        <thead>
                                            <tr className={`border-b text-[13px] font-semibold ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-300' : 'bg-zinc-100 border-zinc-200 text-zinc-700'}`}>
                                                <th className="p-4">Full Name & Username</th>
                                                <th className="p-4">Status</th>
                                                <th className="p-4">Role</th>
                                                <th className="p-4">Last Login</th>
                                                <th className="p-4 text-right">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className={`divide-y text-[13px] font-medium ${isDark ? 'divide-zinc-800 text-zinc-300' : 'divide-zinc-200 text-zinc-700'}`}>
                                            {staff.map((u) => (
                                                <tr key={u.id} className={`transition-colors ${isDark ? 'hover:bg-zinc-900/50' : 'hover:bg-zinc-50'}`}>
                                                    <td className="p-4">
                                                        <p className={`font-semibold text-sm ${isDark ? 'text-white' : 'text-zinc-900'}`}>{u.full_name || 'N/A'}</p>
                                                        <p className="text-zinc-500 dark:text-zinc-400 text-xs font-mono mt-0.5">@{u.username} {u.email ? `• ${u.email}` : ''}</p>
                                                    </td>
                                                    <td className="p-4">
                                                        <span className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${u.is_suspended
                                                            ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:border-rose-800'
                                                            : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800'
                                                            }`}>
                                                            {u.is_suspended ? 'Suspended' : 'Active'}
                                                        </span>
                                                    </td>
                                                    <td className="p-4">
                                                        <p className={`font-semibold text-[13px] capitalize ${isDark ? 'text-white' : 'text-zinc-900'}`}>{u.role === 'front_desk' ? 'Front Desk' : 'Technician'}</p>
                                                        {u.role === 'technician' && (
                                                            <p className={`text-xs font-semibold mt-0.5 ${isDark ? 'text-brand-300' : 'text-brand-600'}`}>
                                                                {u.technician_type === 'third_party' ? `3rd-Party • ${u.specialty || 'No specialty'}` : 'In-House'}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="p-4 text-zinc-500 dark:text-zinc-400 text-xs">
                                                        {u.last_login ? new Date(u.last_login).toLocaleString() : 'Never logged in'}
                                                    </td>
                                                    <td className="p-4 text-right">
                                                        <div className="flex flex-wrap gap-2 justify-end">
                                                            <button
                                                                onClick={() => setEditingUser(u)}
                                                                className={`px-3 py-2 rounded-lg text-[13px] font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-brand-950 hover:bg-brand-900 text-brand-300 border-brand-800' : 'bg-brand-50 hover:bg-brand-100 text-brand-700 border-brand-200'}`}
                                                                title="Edit all user details"
                                                            >
                                                                <Icon name="edit" /> Edit
                                                            </button>
                                                            <button
                                                                onClick={() => handleToggleSuspendUser(u.id, Boolean(u.is_suspended), u.full_name)}
                                                                className={`px-3 py-2 rounded-lg text-[13px] font-semibold border cursor-pointer transition-colors ${u.is_suspended
                                                                    ? isDark ? 'bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border-emerald-800' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                                                    : isDark ? 'bg-amber-950 hover:bg-amber-900 text-amber-300 border-amber-800' : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200'
                                                                    }`}
                                                                title={u.is_suspended ? 'Reactivate Account' : 'Suspend Account'}
                                                            >
                                                                {u.is_suspended ? 'Activate' : 'Suspend'}
                                                            </button>
                                                            <button
                                                                onClick={() => handleDeleteUser(u.id, u.full_name)}
                                                                className={`px-3 py-2 rounded-lg text-[13px] font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                                                                title="Remove Account"
                                                            >
                                                                <Icon name="trash" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </ResponsiveTable>
                                </div>

                                <div className="md:hidden space-y-2">
                                    {staff.map((u) => (
                                        <div key={u.id} className={`border rounded-lg p-3 flex flex-col gap-1.5 ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200'}`}>
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className={`font-semibold text-[13px] truncate ${isDark ? 'text-white' : 'text-zinc-900'}`}>{u.full_name || 'N/A'}</p>
                                                    <p className={`text-xs font-mono truncate ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>@{u.username} {u.email ? `• ${u.email}` : ''}</p>
                                                </div>
                                                <span className={`shrink-0 px-2 py-0.5 rounded-md text-xs font-semibold border ${u.is_suspended
                                                    ? isDark ? 'bg-rose-950 text-rose-300 border-rose-800' : 'bg-rose-50 text-rose-700 border-rose-200'
                                                    : isDark ? 'bg-emerald-950 text-emerald-300 border-emerald-800' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                    }`}>
                                                    {u.is_suspended ? 'Suspended' : 'Active'}
                                                </span>
                                            </div>
                                            <p className={`text-xs font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                                                {u.role === 'front_desk' ? 'Front Desk' : 'Technician'}
                                                {u.role === 'technician' && (u.technician_type === 'third_party'
                                                    ? ` • 3rd-Party${u.specialty ? ` • ${u.specialty}` : ''}`
                                                    : ' • In-House')}
                                                {' • Last login: '}{u.last_login ? new Date(u.last_login).toLocaleString() : 'Never logged in'}
                                            </p>
                                            <div className="flex gap-1.5">
                                                <button
                                                    onClick={() => setEditingUser(u)}
                                                    className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-brand-950 hover:bg-brand-900 text-brand-300 border-brand-800' : 'bg-brand-50 hover:bg-brand-100 text-brand-700 border-brand-200'}`}
                                                    title="Edit all user details"
                                                >
                                                    <Icon name="edit" /> Edit
                                                </button>
                                                <button
                                                    onClick={() => handleToggleSuspendUser(u.id, Boolean(u.is_suspended), u.full_name)}
                                                    className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${u.is_suspended
                                                        ? isDark ? 'bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border-emerald-800' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                                        : isDark ? 'bg-amber-950 hover:bg-amber-900 text-amber-300 border-amber-800' : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200'
                                                        }`}
                                                    title={u.is_suspended ? 'Reactivate Account' : 'Suspend Account'}
                                                >
                                                    {u.is_suspended ? 'Activate' : 'Suspend'}
                                                </button>
                                                <button
                                                    onClick={() => handleDeleteUser(u.id, u.full_name)}
                                                    className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                                                    title="Remove Account"
                                                >
                                                    <Icon name="trash" />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </>
                )}
            </main>
        </div>
    )
}
