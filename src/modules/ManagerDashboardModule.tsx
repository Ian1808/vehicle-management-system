"use client"

import { useState, useEffect, useMemo } from 'react'
import { createClient } from '@/utils/supabase/client'
import { useTheme } from '@/lib/theme'
import Toast from '@/components/ui/Toast'
import Card from '@/components/ui/Card'
import SectionHeading from '@/components/ui/SectionHeading'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import VehicleToolbar from '@/components/ui/VehicleToolbar'
import { filterVehicles } from '@/lib/vehicleSearch'
import { applyVehicleFilters, DEFAULT_VEHICLE_FILTERS, type VehicleFilters } from '@/lib/vehicleFilters'
import CompanyNameModal from '@/components/ui/CompanyNameModal'
import { errorMessage } from '@/lib/errors'
import { MANAGER_ASSIGNABLE_ROLES } from '@/lib/roles'
import { isReleased, vehicleSaveError } from '@/lib/vehicleRules'
import { fetchVehicleStatus } from '@/services/vehicleService'
import VehicleEditModal, { type VehicleEditPayload } from '@/components/admin/VehicleEditModal'
import FrontDeskModule from '@/modules/FrontDeskModule'
import ManagerStaffModule from '@/modules/ManagerStaffModule'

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

const STATUS_FLOW_LABELS: Record<string, string> = {
    intake: 'Intake',
    pending_before_photos: 'Pending Before Photos',
    in_repair: 'In Repair',
    pending_after_photos: 'Pending After Photos',
    completed: 'Completed',
    road_ready: 'Road Ready',
}

export default function ManagerDashboardModule({ embedded = false }: { embedded?: boolean }) {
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
    // Staff management renders inside the dashboard too (no jump to Company Settings)
    const [staffOpen, setStaffOpen] = useState(false)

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
            if (isReleased(await fetchVehicleStatus(editingVehicle.id))) {
                showToast('This vehicle is Road Ready and can only be viewed.', 'error')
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

    async function loadCompanyData(companyId: string) {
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
                    await loadCompanyData(userData.company_id)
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
    }, [supabase])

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

    const fleetStats = {
        total: vehicles.length,
        in_repair: vehicles.filter(v => v.status === 'in_repair').length,
        pending_photos: vehicles.filter(v => v.status === 'pending_before_photos' || v.status === 'pending_after_photos').length,
        completed: vehicles.filter(v => v.status === 'completed').length,
    }

    const staffStats = {
        total: staff.length,
        front_desk: staff.filter(u => u.role === 'front_desk').length,
        inhouse: staff.filter(u => u.role === 'technician' && u.technician_type !== 'third_party').length,
        third_party: staff.filter(u => u.role === 'technician' && u.technician_type === 'third_party').length,
    }

    const maxStaffCount = Math.max(1, staffStats.front_desk, staffStats.inhouse, staffStats.third_party)

    const companySelector = role === 'admin' ? (
        <div className="flex items-center gap-2">
            <span className={`text-[11px] font-extrabold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>👁️ Viewing:</span>
            <select
                value={viewCompanyId || ''}
                onChange={(e) => handleCompanyChange(e.target.value)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-700'}`}
            >
                {companies.length === 0 && <option value="">No companies</option>}
                {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
        </div>
    ) : undefined

    return (
        <div className={`min-h-screen ${embedded ? '' : 'pb-24 lg:pb-0 '}transition-colors duration-200 ${isDark ? 'bg-slate-900 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
            {toast && <Toast message={toast.message} type={toast.type} isDark={isDark} />}

            <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
                {!detailVehicleId && !staffOpen && (
                    <SectionHeading
                        isDark={isDark}
                        title={role === 'admin' ? `Manager Dashboard — ${companyName || 'Select a company'}` : `Company Overview — ${companyName || 'My Company'}`}
                        subtitle={role === 'admin'
                            ? 'Admin preview: inspect any company\'s fleet, staff, and financials. All data below is scoped to the selected company.'
                            : "Your company's fleet, staff, and financials at a glance. Everything is managed right here — intake, repairs, and vehicles."}
                        right={
                            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                                {companySelector}
                                {role === 'admin' && viewCompanyId && (
                                    <button
                                        onClick={() => setEditCompanyOpen(true)}
                                        className="bg-purple-600 hover:bg-purple-500 text-white px-4 py-2.5 rounded-2xl text-xs font-bold shadow-lg transition-all cursor-pointer whitespace-nowrap"
                                    >
                                        ✏️ Edit Company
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
                        onExit={() => setDetailVehicleId(null)}
                    />
                ) : staffOpen ? (
                    <>
                        <div className="mb-4">
                            <button onClick={() => setStaffOpen(false)} className={`text-xs font-bold px-3.5 py-2 rounded-xl border cursor-pointer ${isDark ? 'border-slate-800 bg-slate-950 text-blue-400' : 'border-slate-200 bg-white text-blue-600'}`}>
                                ← Back to Dashboard
                            </button>
                        </div>
                        <ManagerStaffModule embedded />
                    </>
                ) : (
                    <>
                        {/* Financial summary — compact cards so more fits on a page */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-4">
                            {[
                                { label: 'Total Intake Cost', value: intake, color: 'text-rose-400' },
                                { label: 'Repair Outlay', value: repair, color: 'text-amber-400' },
                                { label: 'Market Value', value: market, color: 'text-blue-400' },
                                { label: 'Projected Net Profit', value: profit, color: 'text-emerald-400' },
                            ].map((s) => (
                                <Card key={s.label} isDark={isDark} className="p-3 shadow-md">
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-0.5 leading-tight">{s.label}</p>
                                    <p className={`text-base font-black ${s.color}`}>RM {s.value.toLocaleString()}</p>
                                </Card>
                            ))}
                        </div>

                        {/* Operational + staff KPI strip — compact */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-4">
                            {[
                                { label: 'Total Vehicles', value: fleetStats.total, icon: '🚗' },
                                { label: 'In Repair', value: fleetStats.in_repair, icon: '🔧' },
                                { label: 'Pending Photos', value: fleetStats.pending_photos, icon: '📷' },
                                { label: 'Completed', value: fleetStats.completed, icon: '✅' },
                            ].map((s) => (
                                <Card key={s.label} isDark={isDark} className="p-3 shadow-md">
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-0.5 leading-tight">{s.label}</p>
                                    <p className={`text-base font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{s.icon} {s.value}</p>
                                </Card>
                            ))}
                        </div>

                        {/* Staff overview — compact, with Manage Staff inline */}
                        <Card isDark={isDark} className="p-4 shadow-md mb-6">
                            <h3 className={`text-xs font-black tracking-tight mb-3 ${isDark ? 'text-white' : 'text-slate-900'}`}>👥 Your Staff</h3>
                            <div className="space-y-2">
                                {[
                                    { label: 'Front Desk', value: staffStats.front_desk, color: 'bg-emerald-500' },
                                    { label: 'In-House Technicians', value: staffStats.inhouse, color: 'bg-amber-500' },
                                    { label: 'Third-Party Technicians', value: staffStats.third_party, color: 'bg-rose-500' },
                                ].map((r) => (
                                    <div key={r.label}>
                                        <div className="flex justify-between items-baseline mb-0.5">
                                            <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{r.label}</span>
                                            <span className={`text-xs font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{r.value}</span>
                                        </div>
                                        <div className={`h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                                            <div className={`h-full rounded-full ${r.color}`} style={{ width: `${(r.value / maxStaffCount) * 100}%` }} />
                                        </div>
                                    </div>
                                ))}
                                <p className={`pt-2 text-[10px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {staffStats.total} staff member{staffStats.total === 1 ? '' : 's'} under this company.
                                </p>
                                <button onClick={() => setStaffOpen(true)} className={`w-full px-4 py-2.5 rounded-2xl text-[11px] font-bold border transition-all cursor-pointer text-left ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'}`}>
                                    👥 Manage Staff<br /><span className={`text-[10px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Add / edit / suspend accounts</span>
                                </button>
                            </div>
                        </Card>

                        {/* Active company vehicles */}
                        <h3 className={`text-sm font-black tracking-tight mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>🚗 Company Fleet ({fleetStats.total})</h3>
                        {vehicles.length === 0 ? (
                            <EmptyState isDark={isDark} message="No active vehicles under this company yet. Register one from Front Desk Work." />
                        ) : (
                            <>
                            <VehicleToolbar
                                isDark={isDark}
                                vehicles={vehicles}
                                query={vehicleQuery}
                                onQueryChange={setVehicleQuery}
                                filters={vehicleFilters}
                                onFiltersChange={setVehicleFilters}
                                shown={filteredVehicles.length}
                                total={vehicles.length}
                                accent="purple"
                            />
                            {filteredVehicles.length === 0 ? (
                                <EmptyState isDark={isDark} message="No vehicles match your search and filters." />
                            ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                {filteredVehicles.map((v) => (
                                    <Card key={v.id} isDark={isDark} className="p-6 shadow-xl">
                                        <div className="flex justify-between items-start gap-2 mb-3">
                                            <h4 className={`text-lg font-black tracking-tight ${isDark ? 'text-white' : 'text-blue-950'}`}>{v.plate_number}</h4>
                                            <StatusBadge status={v.status} />
                                        </div>
                                        <p className={`text-xs font-semibold mb-3 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{v.make_model_year || '—'}</p>
                                        <div className={`text-[11px] font-semibold space-y-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            <p>Stage: {STATUS_FLOW_LABELS[v.status] || v.status}</p>
                                            <p>Intake: RM {Number(v.intake_cost || 0).toLocaleString()} · Market: RM {Number(v.market_value || 0).toLocaleString()}</p>
                                        </div>
                                        <div className="mt-4 flex gap-2">
                                            <button
                                                onClick={() => setDetailVehicleId(v.id)}
                                                className="flex-1 bg-purple-600 hover:bg-purple-500 text-white px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
                                            >
                                                Open Vehicle →
                                            </button>
                                            {!isReleased(v.status) && (
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingVehicle(v)}
                                                    className={`px-3 py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-amber-700 border-slate-200'}`}
                                                    title="Edit vehicle details & costs"
                                                >
                                                    ✏️
                                                </button>
                                            )}
                                        </div>
                                    </Card>
                                ))}
                            </div>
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
