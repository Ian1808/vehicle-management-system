"use client"

import { useState, useEffect, useMemo } from 'react'
import { createClient } from '@/utils/supabase/client'
import { useTheme } from '@/lib/theme'
import Toast from '@/components/ui/Toast'
import Card from '@/components/ui/Card'
import SectionHeading from '@/components/ui/SectionHeading'
import EmptyState from '@/components/ui/EmptyState'
import VehicleTable from '@/components/ui/VehicleTable'
import VehicleToolbar from '@/components/ui/VehicleToolbar'
import { filterVehicles } from '@/lib/vehicleSearch'
import { setVehicleInUrl, vehicleFromUrl } from '@/lib/vehicleUrl'
import CountBars from '@/components/ui/CountBars'
import { stageColor } from '@/lib/stageColors'
import { applyVehicleFilters, DEFAULT_VEHICLE_FILTERS, ALL_STATUSES, STATUS_LABELS, type VehicleFilters } from '@/lib/vehicleFilters'
import CompanyNameModal from '@/components/ui/CompanyNameModal'
import { errorMessage } from '@/lib/errors'
import { MANAGER_ASSIGNABLE_ROLES } from '@/lib/roles'
import { isReleased, vehicleSaveError, viewOnlyMessage } from '@/lib/vehicleRules'
import { fetchVehicleStatus } from '@/services/vehicleService'
import VehicleEditModal, { type VehicleEditPayload } from '@/components/admin/VehicleEditModal'
import FrontDeskModule from '@/modules/FrontDeskModule'
import ManagerStaffModule from '@/modules/ManagerStaffModule'
import Icon from '@/components/ui/Icon'

type ToastState = { message: string; type: 'success' | 'error' } | null

type CompanyVehicle = {
    id: string
    plate_number: string
    chassis_number: string
    make_model_year: string
    insurance_panel: string
    bank_name?: string | null
    status: string
    intake_cost?: number | null
    market_value?: number | null
    repair_cost?: number | null
}

type CompanyStaff = {
    id: string
    full_name: string
    role: string
    technician_type?: string | null
    specialty?: string | null
}

export type ManagerView = 'dashboard' | 'vehicles' | 'staff'

type ManagerDashboardModuleProps = {
    view: ManagerView
    onNavigate: (tab: string) => void
}

export default function ManagerDashboardModule({ view, onNavigate }: ManagerDashboardModuleProps) {
    const { isDark } = useTheme()
    const [loading, setLoading] = useState(true)
    const [toast, setToast] = useState<ToastState>(null)
    const [role, setRole] = useState<string | null>(null)
    const [companyName, setCompanyName] = useState('')
    const [viewCompanyId, setViewCompanyId] = useState<string | null>(null)
    const [companies, setCompanies] = useState<{ id: string; name: string }[]>([])
    const [vehicles, setVehicles] = useState<CompanyVehicle[]>([])
    const [staff, setStaff] = useState<CompanyStaff[]>([])
    const [vehicleQuery, setVehicleQuery] = useState('')
    const [vehicleFilters, setVehicleFilters] = useState<VehicleFilters>(DEFAULT_VEHICLE_FILTERS)
    const filteredVehicles = applyVehicleFilters(filterVehicles(vehicles, vehicleQuery), vehicleFilters)
    const [editCompanyOpen, setEditCompanyOpen] = useState(false)
    const [editingVehicle, setEditingVehicle] = useState<CompanyVehicle | null>(null)
    // Opening a fleet vehicle renders its full detail directly in place (no redirect to Front Desk)
    const [detailVehicleId, setDetailVehicleId] = useState<string | null>(null)

    const supabase = useMemo(() => createClient(), [])

    function showToast(message: string, type: 'success' | 'error') {
        setToast({ message, type })
        setTimeout(() => setToast(null), 4000)
    }

    // Manager edits vehicle details / costs for their own company's fleet.
    // The list is already company-scoped, so updating by id stays inside the
    // manager's own company. The DB unique constraint guards duplicate plates.
    async function handleSaveVehicleEdit(payload: VehicleEditPayload): Promise<boolean> {
        if (!editingVehicle) return false
        try {
            const currentStatus = await fetchVehicleStatus(editingVehicle.id)
            if (isReleased(currentStatus)) {
                showToast(viewOnlyMessage(currentStatus), 'error')
                return false
            }
            const { error } = await supabase
                .from('vehicles')
                .update({
                    plate_number: payload.plate_number,
                    chassis_number: payload.chassis_number,
                    make_model_year: payload.make_model_year,
                    insurance_panel: payload.insurance_panel,
                    ...(payload.bank_name !== undefined ? { bank_name: payload.bank_name } : {}),
                    intake_cost: payload.intake_cost,
                    market_value: payload.market_value,
                    repair_cost: payload.repair_cost,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', editingVehicle.id)

            if (error) throw error

            showToast(`Vehicle ${payload.plate_number} updated successfully!`, 'success')
            setEditingVehicle(null)
            if (viewCompanyId) await loadCompanyData(viewCompanyId)
            return true
        } catch (err) {
            const msg = vehicleSaveError(errorMessage(err, 'Failed to update vehicle'))
            showToast(msg.includes('duplicate key value violates unique constraint') ? 'Another vehicle already uses this plate or chassis number.' : msg, 'error')
            return false
        }
    }

    async function loadCompanyData(companyId: string): Promise<CompanyVehicle[]> {
        const [vehRes, staffRes] = await Promise.all([
            supabase
                .from('vehicles')
                .select('*')
                .eq('company_id', companyId)
                .eq('is_deleted', false),
            supabase
                .from('users')
                .select('id, full_name, role, technician_type, specialty')
                .eq('company_id', companyId)
                // Same roles as the Manage Staff list, so the two totals agree.
                .in('role', MANAGER_ASSIGNABLE_ROLES),
        ])

        if (vehRes.error) console.warn('[ManagerDashboard] vehicles fetch:', vehRes.error.message)
        else setVehicles(vehRes.data || [])
        if (staffRes.error) console.warn('[ManagerDashboard] staff fetch:', staffRes.error.message)
        else setStaff(staffRes.data || [])
        return vehRes.data || []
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

                setRole(userData.role)

                if (userData.role === 'manager') {
                    if (!userData.company_id) {
                        showToast('Your account is not assigned to a company yet.', 'error')
                        setTimeout(() => { window.location.href = '/' }, 1500)
                        return
                    }
                    setViewCompanyId(userData.company_id)
                    const { data: company } = await supabase
                        .from('companies')
                        .select('name')
                        .eq('id', userData.company_id)
                        .single()
                    setCompanyName(company?.name || '')
                    const list = await loadCompanyData(userData.company_id)
                    // Reopen the vehicle that was open before a refresh.
                    if (view === 'vehicles') setDetailVehicleId(vehicleFromUrl(list)?.id ?? null)
                } else {
                    // Admin: pick which company to inspect
                    const { data: comps, error: compErr } = await supabase
                        .from('companies')
                        .select('id, name')
                        .order('name', { ascending: true })
                    if (compErr) console.warn('[ManagerDashboard] companies fetch:', compErr.message)
                    setCompanies(comps || [])
                    const first = comps?.[0] || null
                    setViewCompanyId(first?.id || null)
                    setCompanyName(first?.name || '')
                    if (first) await loadCompanyData(first.id)
                }
            } catch (err: unknown) {
                showToast(err instanceof Error ? err.message : 'Initialization failed', 'error')
            } finally {
                setLoading(false)
            }
        }
        init()
    }, [supabase, view])

    async function handleCompanyChange(nextId: string) {
        if (!nextId) return
        setLoading(true)
        setViewCompanyId(nextId)
        const { data: company } = await supabase
            .from('companies')
            .select('name')
            .eq('id', nextId)
            .single()
        setCompanyName(company?.name || '')
        await loadCompanyData(nextId)
        setLoading(false)
    }

    async function handleSaveCompanyName(name: string) {
        if (!viewCompanyId || !name) return
        const { error } = await supabase
            .from('companies')
            .update({ name })
            .eq('id', viewCompanyId)
        if (error) {
            showToast(error.message, 'error')
        } else {
            showToast('Company updated.', 'success')
            setCompanyName(name)
            setEditCompanyOpen(false)
            // Keep the admin company selector list in sync
            const { data } = await supabase
                .from('companies')
                .select('id, name')
                .order('name', { ascending: true })
            if (data) setCompanies(data)
        }
    }

    // ---- Company metrics ----
    const intake = vehicles.reduce((a, v) => a + Number(v.intake_cost || 0), 0)
    const market = vehicles.reduce((a, v) => a + Number(v.market_value || 0), 0)
    const repair = vehicles.reduce((a, v) => a + Number(v.repair_cost || 0), 0)
    const profit = market - (intake + repair)

    const staffStats = {
        front_desk: staff.filter(u => u.role === 'front_desk').length,
        inhouse: staff.filter(u => u.role === 'technician' && u.technician_type !== 'third_party').length,
        third_party: staff.filter(u => u.role === 'technician' && u.technician_type === 'third_party').length,
    }

    const companySelector = role === 'admin' ? (
        <div className="flex items-center gap-2">
            <span className={`text-xs font-semibold ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}><Icon name="eye" /> Viewing:</span>
            <select
                value={viewCompanyId || ''}
                onChange={(e) => handleCompanyChange(e.target.value)}
                className={`px-3 py-2 rounded-lg text-[13px] font-semibold border cursor-pointer ${isDark ? 'bg-zinc-800 border-zinc-700 text-white' : 'bg-white border-zinc-200 text-zinc-700'}`}
            >
                {companies.length === 0 && <option value="">No companies</option>}
                {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
        </div>
    ) : undefined

    if (view === 'staff') return <ManagerStaffModule />

    return (
        <div className={`min-h-screen transition-colors duration-200 bg-background text-foreground`}>
            {toast && <Toast message={toast.message} type={toast.type} isDark={isDark} />}

            <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
                {!detailVehicleId && (
                    <SectionHeading
                        isDark={isDark}
                        title={view === 'vehicles' ? 'Vehicles' : 'Dashboard'}
                        subtitle={companyName || (role === 'admin' ? 'Select a company' : 'My company')}
                        right={
                            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                                {companySelector}
                                {role === 'admin' && viewCompanyId && (
                                    <button
                                        onClick={() => setEditCompanyOpen(true)}
                                        className="bg-brand-600 hover:bg-brand-500 text-white px-4 py-2.5 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                        <Icon name="edit" /> Edit Company
                                    </button>
                                )}
                            </div>
                        }
                    />
                )}

                {loading ? (
                    <EmptyState isDark={isDark} message="Loading your company dashboard..." />
                ) : !viewCompanyId ? (
                    <Card isDark={isDark} className="p-8">
                        <EmptyState isDark={isDark} message="No company selected. Create a company in the Admin Hub first." />
                    </Card>
                ) : detailVehicleId ? (
                    <FrontDeskModule
                        key={detailVehicleId}
                        embedded
                        detailOnly
                        initialVehicleId={detailVehicleId}
                        onExit={() => { setDetailVehicleId(null); setVehicleInUrl(null) }}
                    />
                ) : view === 'dashboard' ? (
                    <div className="space-y-5">
                        <section className="rounded-2xl bg-brand-600 px-5 pt-5 pb-2 text-white sm:px-7 sm:pt-7 sm:pb-3 dark:bg-brand-800">
                            <h3 className="text-sm text-brand-100">Projected net profit</h3>
                            <p className={`mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl`}>
                                RM {profit.toLocaleString()}
                            </p>
                            <dl className="mt-5 grid border-t border-white/25 sm:grid-cols-3 sm:gap-8">
                                {[
                                    { label: 'Market value', value: market },
                                    { label: 'Intake cost', value: intake },
                                    { label: 'Repair cost', value: repair },
                                ].map((s) => (
                                    <div key={s.label} className="flex items-baseline justify-between gap-4 border-b border-white/25 py-3 last:border-0 sm:block sm:border-0 sm:py-4">
                                        <dt className="text-sm text-brand-100">{s.label}</dt>
                                        <dd className="text-xl font-semibold tabular-nums">RM {s.value.toLocaleString()}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>

                        <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7 dark:border-zinc-800 dark:bg-zinc-900">
                            <div className="mb-5 flex items-baseline justify-between gap-4">
                                <h3 className="text-lg font-semibold">{vehicles.length} vehicle{vehicles.length === 1 ? '' : 's'} by stage</h3>
                                <button onClick={() => onNavigate('vehicles')} className="cursor-pointer text-sm font-medium text-brand-600 underline underline-offset-2 dark:text-brand-300">
                                    See all vehicles
                                </button>
                            </div>
                            <CountBars
                                rows={ALL_STATUSES.map((key) => ({
                                    label: STATUS_LABELS[key],
                                    value: vehicles.filter(v => v.status === key).length,
                                    color: stageColor(key).solid,
                                }))}
                            />
                        </section>

                        <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7 dark:border-zinc-800 dark:bg-zinc-900">
                            <div className="mb-5 flex items-baseline justify-between gap-4">
                                <h3 className="text-lg font-semibold">{staff.length} staff</h3>
                                <button onClick={() => onNavigate('staff')} className="cursor-pointer text-sm font-medium text-brand-600 underline underline-offset-2 dark:text-brand-300">
                                    Manage staff
                                </button>
                            </div>
                            <CountBars
                                rows={[
                                    { label: 'Front desk', value: staffStats.front_desk },
                                    { label: 'In-house technicians', value: staffStats.inhouse },
                                    { label: 'Third-party technicians', value: staffStats.third_party },
                                ]}
                            />
                        </section>
                    </div>
                ) : (
                    <>
                        {vehicles.length === 0 ? (
                            <EmptyState isDark={isDark} message="No active vehicles under this company yet. Front desk staff can add one." />
                        ) : (
                            <>
                            <VehicleToolbar
                                vehicles={vehicles}
                                query={vehicleQuery}
                                onQueryChange={setVehicleQuery}
                                filters={vehicleFilters}
                                onFiltersChange={setVehicleFilters}
                                shown={filteredVehicles.length}
                                total={vehicles.length}
                            />
                            {filteredVehicles.length === 0 ? (
                                <EmptyState isDark={isDark} message="No vehicles match your search and filters." />
                            ) : (
                                <VehicleTable
                                    vehicles={filteredVehicles}
                                    onOpen={(v) => { setDetailVehicleId(v.id); setVehicleInUrl(v.id) }}
                                    actions={(v) => !isReleased(v.status) && (
                                        <button
                                            type="button"
                                            onClick={() => setEditingVehicle(v)}
                                            aria-label={`Edit ${v.plate_number}`}
                                            title="Edit vehicle details and costs"
                                            className="grid h-10 w-10 cursor-pointer place-items-center rounded-lg text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-white"
                                        >
                                            <Icon name="edit" className="h-[18px] w-[18px]" />
                                        </button>
                                    )}
                                />
                            )}
                            </>
                        )}
                    </>
                )}
            </main>

            {editCompanyOpen && (
                <CompanyNameModal
                    title="Edit Company"
                    initialName={companyName}
                    isDark={isDark}
                    accent="purple"
                    onSave={handleSaveCompanyName}
                    onClose={() => setEditCompanyOpen(false)}
                />
            )}

            {editingVehicle && (
                <VehicleEditModal
                    key={editingVehicle.id}
                    vehicle={{
                        id: editingVehicle.id,
                        plate_number: editingVehicle.plate_number,
                        chassis_number: editingVehicle.chassis_number || '',
                        make_model_year: editingVehicle.make_model_year,
                        insurance_panel: editingVehicle.insurance_panel || '',
                        bank_name: editingVehicle.bank_name || '',
                        intake_cost: Number(editingVehicle.intake_cost || 0),
                        market_value: Number(editingVehicle.market_value || 0),
                        repair_cost: Number(editingVehicle.repair_cost || 0),
                    }}
                    isDark={isDark}
                    onClose={() => setEditingVehicle(null)}
                    onSave={handleSaveVehicleEdit}
                />
            )}
        </div>
    )
}
