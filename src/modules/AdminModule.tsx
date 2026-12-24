"use client"

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/utils/supabase/client'
import { addWatermarkToFile } from '@/utils/watermark'
import { errorMessage } from '@/lib/errors'
import { uniqueFileSuffix } from '@/lib/uploadUtils'
import { useTheme } from '@/lib/theme'
import Toast from '@/components/ui/Toast'
import ConfirmModal from '@/components/ui/ConfirmModal'
import PreviewModal from '@/components/ui/PreviewModal'
import Card from '@/components/ui/Card'
import StatusBadge from '@/components/ui/StatusBadge'
import SectionHeading from '@/components/ui/SectionHeading'
import EmptyState from '@/components/ui/EmptyState'
import { filterVehicles } from '@/lib/vehicleSearch'
import { applyVehicleFilters, DEFAULT_VEHICLE_FILTERS, type VehicleFilters } from '@/lib/vehicleFilters'
import VehicleToolbar from '@/components/ui/VehicleToolbar'
import ResponsiveTable from '@/components/ui/ResponsiveTable'
import CompanyNameModal from '@/components/ui/CompanyNameModal'
import StaffUserModal, { type StaffUserPayload } from '@/components/admin/StaffUserModal'
import StaffEditModal, { type StaffEditPayload } from '@/components/admin/StaffEditModal'
import ThirdPartyAssignmentPanel from '@/components/assignments/ThirdPartyAssignmentPanel'
import { type BankRecord } from '@/components/admin/BankModal'
import { type InsurancePanelRecord } from '@/components/admin/InsurancePanelModal'
import VehicleAuditGrid from '@/components/admin/VehicleAuditGrid'
import AdditionalPhotosGrid from '@/components/admin/AdditionalPhotosGrid'
import VehicleEditModal, { type VehicleEditPayload } from '@/components/admin/VehicleEditModal'
import { getPhotoStageRules } from '@/lib/photoStages'
import { PHOTO_CATEGORIES } from '@/lib/photoCategories'
import { ROLE_OPTIONS } from '@/lib/roles'
import { isReleased, vehicleSaveError } from '@/lib/vehicleRules'

type Vehicle = {
    id: string
    plate_number: string
    chassis_number: string
    make_model_year: string
    insurance_panel: string
    bank_name?: string | null
    status: string
    intake_cost: number
    market_value: number
    repair_cost: number
    is_deleted?: boolean
    created_at: string
    company_id?: string | null
    companies?: { name: string } | null
}

type UserProfile = {
    id: string
    username: string
    email?: string
    full_name: string
    role: string
    is_suspended?: boolean
    last_login?: string
    created_at?: string
    company_id?: string | null
    companies?: { id: string; name: string } | null
    technician_type?: string | null
    specialty?: string | null
}

type CompanyRecord = {
    id: string
    name: string
    created_at?: string
}

type AdminBankRow = BankRecord & { companies?: { name: string } | null }

type MediaItem = {
    id: string
    category: string
    file_url: string
    media_type: string
    vehicle_id: string
}

type Toast = {
    message: string
    type: 'success' | 'error'
}

type ConfirmModal = {
    title: string
    message: string
    confirmText?: string
    confirmVariant?: 'primary' | 'danger' | 'success'
    onConfirm: () => void
}

type PreviewMedia = {
    items: { url: string; title: string }[]
    index: number
}

type ScanLogEntry = {
    plate: string
    model: string
    score: number
    filled: number
    total: number
    ts: number
}

const TABS = [
    { key: 'overview', icon: '📊', short: 'Overview', title: 'Central Overview' },
    { key: 'vehicles', icon: '🚗', short: 'Vehicles', title: 'Vehicle Master Registry' },
    { key: 'users', icon: '👥', short: 'Users', title: 'Staff & User Management' },
    { key: 'companies', icon: '🏢', short: 'Companies', title: 'Companies' },
    { key: 'banks', icon: '🏦', short: 'Banks', title: 'Banks & Insurance' },
    { key: 'scanlogs', icon: '🔍', short: 'Scan Logs', title: 'OCR Scan Scores' },
    { key: 'trash', icon: '🗑️', short: 'Trash', title: 'Trash / Recovery' },
] as const

// The Admin page is admin work only. To preview another module (manager,
// front desk, technician, …) use "👁 Log in as" in the Staff section instead.
const ROLE_FILTERS = ['all', 'admin', 'manager', 'front_desk', 'technician'] as const

const DOCUMENT_CATEGORIES = ['grant', 'jpj', 'insurance', 'ber'] as const

function adminDocumentLabel(category: string): string {
    return category === 'grant' ? 'Vehicle Grant (VOC)' : category === 'jpj' ? 'JPJ Inspection' : category === 'insurance' ? 'Insurance' : 'BER Form'
}

const STATUS_LABELS: Record<string, string> = {
    intake: 'Intake',
    pending_before_photos: 'Pending Before Photos',
    in_repair: 'In Repair',
    pending_after_photos: 'Pending After Photos',
    completed: 'Completed',
    road_ready: 'Road Ready',
}

export default function AdminModule() {
    const [activeTab, setActiveTab] = useState<'overview' | 'vehicles' | 'users' | 'companies' | 'banks' | 'scanlogs' | 'trash'>('overview')
    // Accordion: when true, all section cards are collapsed and no content shows.
    const [collapsed, setCollapsed] = useState(false)
    // Customizable sections: reorder + hide, persisted to localStorage.
    const [sectionOrder, setSectionOrder] = useState<string[]>(() => TABS.map(t => t.key))
    const [hiddenSections, setHiddenSections] = useState<string[]>([])
    const [customizeOpen, setCustomizeOpen] = useState(false)

    // Load saved section layout once.
    useEffect(() => {
        const saved = window.localStorage.getItem('vms_admin_sections')
        if (!saved) return
        try {
            const parsed = JSON.parse(saved)
            const validKeys = TABS.map(t => t.key)
            if (Array.isArray(parsed.order)) {
                const order = parsed.order.filter((k: string) => (validKeys as string[]).includes(k))
                // Hydrating from localStorage can only happen after mount; the
                // server render has no access to it, so this is not derivable state.
                // eslint-disable-next-line react-hooks/set-state-in-effect
                if (order.length) setSectionOrder(order)
            }
            if (Array.isArray(parsed.hidden)) {
                // eslint-disable-next-line react-hooks/set-state-in-effect
                setHiddenSections(parsed.hidden.filter((k: string) => (validKeys as string[]).includes(k)))
            }
        } catch {
            // Ignore corrupted saved layout and fall back to defaults.
        }
    }, [])

    // Persist layout on any change.
    useEffect(() => {
        window.localStorage.setItem('vms_admin_sections', JSON.stringify({ order: sectionOrder, hidden: hiddenSections }))
    }, [sectionOrder, hiddenSections])

    const visibleTabs = sectionOrder.filter(k => !hiddenSections.includes(k))

    function moveSection(key: string, dir: -1 | 1) {
        setSectionOrder(prev => {
            const idx = prev.indexOf(key)
            const target = idx + dir
            if (idx === -1 || target < 0 || target >= prev.length) return prev
            const next = [...prev]
            ;[next[idx], next[target]] = [next[target], next[idx]]
            return next
        })
    }

    function toggleSectionHidden(key: string) {
        setHiddenSections(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key])
    }

    function resetSectionLayout() {
        setSectionOrder(TABS.map(t => t.key))
        setHiddenSections([])
    }
    const [vehicles, setVehicles] = useState<Vehicle[]>([])
    const [vehicleQuery, setVehicleQuery] = useState('')
    const [vehicleFilters, setVehicleFilters] = useState<VehicleFilters>(DEFAULT_VEHICLE_FILTERS)
    const filteredVehicles = applyVehicleFilters(filterVehicles(vehicles, vehicleQuery), vehicleFilters)
    const [deletedVehicles, setDeletedVehicles] = useState<Vehicle[]>([])
    const [banks, setBanks] = useState<AdminBankRow[]>([])
    const [insurancePanels, setInsurancePanels] = useState<InsurancePanelRecord[]>([])
    const [users, setUsers] = useState<UserProfile[]>([])
    const [companies, setCompanies] = useState<CompanyRecord[]>([])
    const [editingCompany, setEditingCompany] = useState<CompanyRecord | null>(null)
    const [deleteCompanyTarget, setDeleteCompanyTarget] = useState<CompanyRecord | null>(null)
    const [scanLogs, setScanLogs] = useState<ScanLogEntry[]>([])
    const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null)
    const [mediaItems, setMediaItems] = useState<MediaItem[]>([])

    const [loading, setLoading] = useState(true)
    const [toast, setToast] = useState<Toast | null>(null)
    const [confirmModal, setConfirmModal] = useState<ConfirmModal | null>(null)
    const [previewMedia, setPreviewMedia] = useState<PreviewMedia | null>(null)

    const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null)

    // Staged edit session — same flow as the manager detail view: view-only by
    // default, "Edit Details" unlocks editing, changes are staged and only
    // applied when the user confirms Save (otherwise discarded).
    const [editMode, setEditMode] = useState(false)
    const [showEnterEdit, setShowEnterEdit] = useState(false)
    const [showSaveDiscard, setShowSaveDiscard] = useState(false)
    const [stagedVehicle, setStagedVehicle] = useState<VehicleEditPayload | null>(null)
    const [stagedStatus, setStagedStatus] = useState<string | null>(null)
    const [pendingDocOps, setPendingDocOps] = useState<{ type: 'upload' | 'remove'; category: string; file?: File }[]>([])
    const [pendingPhotoRemovals, setPendingPhotoRemovals] = useState<MediaItem[]>([])
    const [uploadingCategory, setUploadingCategory] = useState<string | null>(null)
    const commitAssignmentsRef = useRef<(() => Promise<void>) | null>(null)
    const resetAssignmentsRef = useRef<(() => void) | null>(null)

    // New Staff User Modal State
    const [showUserModal, setShowUserModal] = useState(false)
    const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'admin' | 'manager' | 'front_desk' | 'technician'>('all')
    const [newCompanyName, setNewCompanyName] = useState('')

    // Edit User Modal State (details, role, company, password)
    const [editingUser, setEditingUser] = useState<UserProfile | null>(null)

    // Impersonation: user currently being "logged in as" (in-flight guard for the button)
    const [impersonatingUserId, setImpersonatingUserId] = useState<string | null>(null)

    // Theme State ('dark' | 'light') — shared across all pages via useTheme()
    const { isDark } = useTheme()

    const supabase = createClient()

    function showToast(message: string, type: 'success' | 'error') {
        setToast({ message, type })
        setTimeout(() => setToast(null), 4000)
    }

    async function fetchAllData() {
        setLoading(true)
        const vehiclesList = await fetchVehicles()
        await Promise.all([
            fetchDeletedVehicles(),
            fetchBanks(),
            fetchInsurancePanels(),
            fetchUsers(),
            fetchCompanies()
        ])
        await fetchScanLogs(vehiclesList)
        setLoading(false)
    }

    // Access check + initial load. Kept after fetchAllData's declaration so the
    // effect body never references a binding declared later in the component;
    // all effects run after mount, so this ordering is purely readability.
    useEffect(() => {
        async function checkAdminAccess() {
            const { data: { user }, error: authError } = await supabase.auth.getUser()
            if (!user || authError) {
                window.location.href = '/login'
                return
            }

            const { data: userData, error: userError } = await supabase
                .from('users')
                .select('role, full_name, username')
                .eq('id', user.id)
                .single()

            if (userError || !userData || userData.role !== 'admin') {
                showToast('Access Denied: Restricted to system administrators.', 'error')
                setTimeout(() => { window.location.href = '/' }, 1500)
                return
            }

            fetchAllData()
        }
        checkAdminAccess()
    }, [])

    async function fetchVehicles(): Promise<Vehicle[]> {
        const { data, error } = await supabase
            .from('vehicles')
            .select('*, companies(name)')
            .eq('is_deleted', false)
            .order('created_at', { ascending: false })

        if (error) {
            // companies table may not exist yet if the DB migration hasn't been run
            console.warn('vehicles→companies join failed, falling back to plain vehicles:', error.message)
            const fallback = await supabase
                .from('vehicles')
                .select('*')
                .eq('is_deleted', false)
                .order('created_at', { ascending: false })
            if (fallback.error) {
                showToast(fallback.error.message, 'error')
                return []
            }
            return fallback.data || []
        }
        setVehicles(data || [])
        return data || []
    }

    async function fetchDeletedVehicles() {
        const { data, error } = await supabase
            .from('vehicles')
            .select('*')
            .eq('is_deleted', true)
            .order('created_at', { ascending: false })

        if (error) showToast(error.message, 'error')
        else setDeletedVehicles(data || [])
    }

    async function fetchBanks() {
        const { data, error } = await supabase
            .from('banks')
            .select('*, companies(name)')
            .order('bank_name', { ascending: true })

        if (error) {
            console.warn('Banks table might not exist yet:', error.message)
            const fallback = await supabase
                .from('banks')
                .select('*')
                .order('bank_name', { ascending: true })
            if (fallback.error) showToast(fallback.error.message, 'error')
            else setBanks(fallback.data || [])
        } else {
            setBanks(data || [])
        }
    }

    async function fetchInsurancePanels() {
        const { data, error } = await supabase
            .from('insurance_panels')
            .select('*, companies(name)')
            .order('name', { ascending: true })

        if (error) {
            console.warn('insurance_panels table might not exist yet:', error.message)
            setInsurancePanels([])
        } else {
            setInsurancePanels(data || [])
        }
    }

    async function fetchUsers() {
        const { data, error } = await supabase
            .from('users')
            .select('*, companies(id, name)')
            .order('full_name', { ascending: true })

        if (error) {
            // companies table may not exist yet if the DB migration hasn't been run
            console.warn('users→companies join failed, falling back to plain users:', error.message)
            const fallback = await supabase
                .from('users')
                .select('*')
                .order('full_name', { ascending: true })

            if (fallback.error) showToast(fallback.error.message, 'error')
            else setUsers(fallback.data || [])
        } else {
            setUsers(data || [])
        }
    }

    async function fetchCompanies() {
        const { data, error } = await supabase
            .from('companies')
            .select('*')
            .order('name', { ascending: true })

        if (error) {
            console.warn('Companies table might not exist yet:', error.message)
            setCompanies([])
        } else {
            setCompanies(data || [])
        }
    }

    async function handleSaveCompanyName(name: string) {
        if (!editingCompany || !name) return
        const { error } = await supabase
            .from('companies')
            .update({ name })
            .eq('id', editingCompany.id)
        if (error) {
            showToast(error.message, 'error')
        } else {
            showToast(`Company renamed to "${name}".`, 'success')
            setEditingCompany(null)
            await fetchCompanies()
        }
    }

    function requestDeleteCompany(c: CompanyRecord) {
        setDeleteCompanyTarget(c)
    }

    async function confirmDeleteCompany() {
        if (!deleteCompanyTarget) return
        const { error } = await supabase
            .from('companies')
            .delete()
            .eq('id', deleteCompanyTarget.id)
        if (error) {
            showToast(error.message, 'error')
        } else {
            showToast(`Company "${deleteCompanyTarget.name}" deleted.`, 'success')
            setDeleteCompanyTarget(null)
            await fetchCompanies()
        }
    }

    async function fetchScanLogs(vehiclesList: Vehicle[]) {
        const plateById = new Map(vehiclesList.map(v => [v.id, v.plate_number]))
        const { data, error } = await supabase
            .from('vehicle_media')
            .select('vehicle_id, file_url')
            .eq('media_type', 'scan_log')

        if (error) {
            console.warn('Could not load OCR scan logs:', error.message)
            setScanLogs([])
            return
        }

        const rows: ScanLogEntry[] = []
        for (const item of data || []) {
            try {
                const payload = JSON.parse(item.file_url)
                rows.push({
                    plate: plateById.get(item.vehicle_id) || '(deleted vehicle)',
                    model: payload.model || 'unknown',
                    score: Number(payload.score) || 0,
                    filled: Number(payload.filled) || 0,
                    total: Number(payload.total) || 7,
                    ts: Number(payload.ts) || 0,
                })
            } catch {
                /* skip malformed records */
            }
        }
        rows.sort((a, b) => b.ts - a.ts)
        setScanLogs(rows)
    }

    async function fetchMedia(vehicleId: string) {
        const { data, error } = await supabase
            .from('vehicle_media')
            .select('*')
            .eq('vehicle_id', vehicleId)

        if (error) showToast(error.message, 'error')
        else setMediaItems(data || [])
    }

    const selectVehicle = (v: Vehicle) => {
        setSelectedVehicle(v)
        fetchMedia(v.id)
    }

    async function handleCreateStaffUser(payload: StaffUserPayload): Promise<boolean> {
        if (!payload.username.trim() || !payload.email.trim() || !payload.password.trim() || !payload.fullName.trim()) return false

        try {
            // Server route: creates the account with the service-role admin API, so the
            // admin's own session is never replaced and a failed write rolls the auth
            // user back (no orphan email that blocks retries).
            const res = await fetch('/api/admin/users', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fullName: payload.fullName,
                    username: payload.username,
                    email: payload.email,
                    password: payload.password,
                    role: payload.role,
                    companyId: payload.companyId || null,
                    technicianType: payload.technicianType,
                    specialty: payload.specialty,
                }),
            })
            const body = await res.json().catch(() => ({} as Record<string, unknown>))

            if (!res.ok) {
                showToast(String(body.message || 'Failed to create staff account.'), 'error')
                return false
            }

            showToast('Staff member registered successfully!', 'success')
            fetchUsers()
            return true
        } catch (err) {
            showToast(errorMessage(err, 'Failed to create staff account.'), 'error')
            return false
        }
    }

    async function handleCreateCompany() {
        const name = newCompanyName.trim()
        if (!name) {
            showToast('Please enter a company name.', 'error')
            return
        }
        try {
            const { error } = await supabase
                .from('companies')
                .insert([{ name }])

            if (error) throw error
            setNewCompanyName('')
            showToast(`Company "${name}" created successfully!`, 'success')
            await fetchCompanies()
        } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Failed to create company.', 'error')
        }
    }

    async function handleUpdateUserCompany(userId: string, companyId: string) {
        const companyName = companies.find(c => c.id === companyId)?.name || 'No company'
        setConfirmModal({
            title: 'Confirm Company Change',
            message: `Move this user to "${companyName}"? Staff in the same company share vehicles and work together.`,
            confirmText: 'Update Company',
            confirmVariant: 'success',
            onConfirm: async () => {
                setConfirmModal(null)
                const { error } = await supabase
                    .from('users')
                    .update({ company_id: companyId || null })
                    .eq('id', userId)

                if (error) {
                    showToast('Error updating company: ' + error.message, 'error')
                } else {
                    showToast('User company updated successfully!', 'success')
                    fetchUsers()
                }
            }
        })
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
                    fetchUsers()
                }
            }
        })
    }

    async function handleEditStaffUser(payload: StaffEditPayload): Promise<{ ok: boolean; error?: string }> {
        const updatePayload: Record<string, unknown> = {
            full_name: payload.fullName,
            username: payload.username,
            role: payload.role,
            company_id: payload.companyId || null,
            technician_type: payload.role === 'technician' ? (payload.technicianType || 'inhouse') : null,
            specialty: payload.role === 'technician' && payload.technicianType === 'third_party' ? (payload.specialty || null) : null,
        }
        const { error } = await supabase
            .from('users')
            .update(updatePayload)
            .eq('id', editingUser?.id)

        if (error) return { ok: false, error: error.message }

        showToast('Staff account updated successfully!', 'success')
        fetchUsers()
        setEditingUser(null)
        return { ok: true }
    }

    async function handleDeleteUser(userId: string, name: string) {
        setConfirmModal({
            title: 'Confirm Account Removal',
            message: `Are you sure you want to remove staff account "${name}"? This action cannot be undone.`,
            confirmText: 'Remove Staff',
            confirmVariant: 'danger',
            onConfirm: async () => {
                setConfirmModal(null)
                // Server route removes the login account AND the profile row, so the
                // email can be reused right away (a leftover auth user would otherwise
                // make re-creation fail with "already registered").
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
                    fetchUsers()
                } catch (err) {
                    showToast('Error removing user: ' + (errorMessage(err, 'unknown error')), 'error')
                }
            }
        })
    }

    async function handleStatusOverride(vehicleId: string, newStatus: string) {
        const { error } = await supabase
            .from('vehicles')
            .update({ status: newStatus, updated_at: new Date().toISOString() })
            .eq('id', vehicleId)

        if (error) {
            showToast('Error overriding status: ' + error.message, 'error')
        } else {
            showToast(`Status overridden to: ${newStatus.replace(/_/g, ' ').toUpperCase()}`, 'success')
            if (selectedVehicle) {
                setSelectedVehicle({ ...selectedVehicle, status: newStatus })
            }
            fetchVehicles()
        }
    }

    async function handleSoftDelete(vehicleId: string, plate: string) {
        setConfirmModal({
            title: 'Confirm Soft Delete',
            message: `Are you sure you want to move vehicle "${plate}" to trash?`,
            confirmText: 'Move to Trash',
            confirmVariant: 'danger',
            onConfirm: async () => {
                setConfirmModal(null)
                const { error } = await supabase
                    .from('vehicles')
                    .update({ is_deleted: true })
                    .eq('id', vehicleId)

                if (error) {
                    showToast('Error deleting vehicle: ' + error.message, 'error')
                } else {
                    showToast('Vehicle moved to trash.', 'success')
                    if (selectedVehicle?.id === vehicleId) setSelectedVehicle(null)
                    fetchAllData()
                }
            }
        })
    }

    async function handleRestoreVehicle(vehicleId: string) {
        const { error } = await supabase
            .from('vehicles')
            .update({ is_deleted: false })
            .eq('id', vehicleId)

        if (error) {
            showToast('Error restoring vehicle: ' + error.message, 'error')
        } else {
            showToast('Vehicle restored successfully!', 'success')
            fetchAllData()
        }
    }

    // ---- Staged edit session (view-only default; Edit Details unlocks) ----

    // A Road Ready vehicle is view-only. An admin can still move it back to an
    // earlier status, which unlocks the rest once saved.
    const canEditDetails = editMode && !isReleased(selectedVehicle?.status)

    function clearStaged() {
        setStagedVehicle(null)
        setStagedStatus(null)
        setPendingDocOps([])
        setPendingPhotoRemovals([])
    }

    function hasStagedChanges() {
        return !!stagedVehicle || !!stagedStatus || pendingDocOps.length > 0 || pendingPhotoRemovals.length > 0
    }

    // Enter-edit confirm modal.
    function requestEnterEditMode() {
        setShowEnterEdit(true)
    }

    // ✏️ Edit Vehicle modal in edit mode stages instead of persisting.
    async function stageVehicleEdit(payload: VehicleEditPayload): Promise<boolean> {
        if (!selectedVehicle) return false
        try {
            const plate = payload.plate_number.trim()
            const chassis = payload.chassis_number.trim()
            const [plateRes, chassisRes] = await Promise.all([
                supabase.from('vehicles').select('id').eq('is_deleted', false).neq('id', selectedVehicle.id).eq('plate_number', plate).limit(1),
                chassis ? supabase.from('vehicles').select('id').eq('is_deleted', false).neq('id', selectedVehicle.id).eq('chassis_number', chassis).limit(1) : Promise.resolve({ data: null, error: null }),
            ])
            if (plateRes.data && plateRes.data.length > 0) {
                showToast(`Another vehicle already uses plate number "${payload.plate_number}".`, 'error')
                return false
            }
            if (chassisRes.data && chassisRes.data.length > 0) {
                showToast(`Another vehicle already uses chassis number "${payload.chassis_number}".`, 'error')
                return false
            }
            setStagedVehicle(payload)
            setEditingVehicle(null)
            showToast('Vehicle details staged — confirm Save to apply.', 'success')
            return true
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Failed to stage vehicle changes'
            showToast(msg, 'error')
            return false
        }
    }

    // Document staging (mirrors the manager flow).
    async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>, category: string) {
        const file = e.target.files?.[0]
        if (!file || !selectedVehicle) return
        if (file.size > 5 * 1024 * 1024) {
            showToast('File is too large. Maximum size is 5MB.', 'error')
            e.target.value = ''
            return
        }
        setPendingDocOps(ops => [...ops.filter(o => !(o.type === 'upload' && o.category === category)), { type: 'upload', category, file }])
        showToast(`${adminDocumentLabel(category)} queued — confirm Save to upload.`, 'success')
        e.target.value = ''
    }

    function stageDocRemove(category: string) {
        setPendingDocOps(ops => [...ops.filter(o => !(o.type === 'remove' && o.category === category)), { type: 'remove', category }])
        showToast(`${adminDocumentLabel(category)} removal staged — confirm Save to apply.`, 'success')
    }

    // Photo removal staging (toggleable; staging stays in-session).
    function requestRemovePhoto(item: MediaItem) {
        const alreadyStaged = pendingPhotoRemovals.some(p => p.id === item.id)
        if (alreadyStaged) {
            setPendingPhotoRemovals(list => list.filter(p => p.id !== item.id))
            showToast('Photo removal undone.', 'success')
        } else {
            setPendingPhotoRemovals(list => [...list, item])
            showToast('Photo removal staged — confirm Save to apply.', 'success')
        }
    }

    // Apply all staged changes on Save. Order: master record → docs (upload then
    // remove) → photos → status → third-party assignments → refresh.
    async function handleSaveChanges() {
        if (!selectedVehicle) return

        if (stagedVehicle) {
            const { error } = await supabase
                .from('vehicles')
                .update({
                    plate_number: stagedVehicle.plate_number,
                    chassis_number: stagedVehicle.chassis_number,
                    make_model_year: stagedVehicle.make_model_year,
                    insurance_panel: stagedVehicle.insurance_panel,
                    ...(stagedVehicle.bank_name !== undefined ? { bank_name: stagedVehicle.bank_name } : {}),
                    intake_cost: stagedVehicle.intake_cost,
                    market_value: stagedVehicle.market_value,
                    repair_cost: stagedVehicle.repair_cost,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', selectedVehicle.id)
            if (error) { showToast('Error saving vehicle details: ' + vehicleSaveError(error.message), 'error'); return }
            setSelectedVehicle(prev => prev ? { ...prev, ...stagedVehicle } : prev)
        }

        // Documents: uploads first, then removals.
        for (const op of pendingDocOps) {
            if (op.type === 'upload' && op.file) {
                const label = adminDocumentLabel(op.category)
                setUploadingCategory(op.category)
                try {
                    const watermarkLabel = `CONFIDENTIAL • ${selectedVehicle.plate_number} • ${op.category.toUpperCase()} • ${new Date().toLocaleDateString()}`
                    const fileToUpload = await addWatermarkToFile(op.file, watermarkLabel)
                    const existing = mediaItems.find(m => m.media_type === 'document' && m.category === op.category)
                    if (existing) {
                        await supabase.from('vehicle_media').delete().eq('id', existing.id)
                    }
                    const fileExt = fileToUpload.name.split('.').pop()?.toLowerCase() || 'jpg'
                    const fileName = `${selectedVehicle.id}/docs/${op.category}_${uniqueFileSuffix()}.${fileExt}`
                    const { data: uploadData, error: uploadError } = await supabase.storage
                        .from('vehicle-files')
                        .upload(fileName, fileToUpload, { cacheControl: '3600', upsert: true })
                    if (uploadError) throw uploadError
                    const { data: publicURLData } = supabase.storage.from('vehicle-files').getPublicUrl(uploadData.path)
                    const { data: { user } } = await supabase.auth.getUser()
                    await supabase.from('vehicle_media').insert([{
                        vehicle_id: selectedVehicle.id,
                        media_type: 'document',
                        category: op.category,
                        file_url: publicURLData.publicUrl,
                        uploaded_by: user?.id ?? null,
                    }])
                } catch (err) {
                    showToast(errorMessage(err, `${label} upload failed`), 'error')
                    return
                } finally {
                    setUploadingCategory(null)
                }
            } else if (op.type === 'remove') {
                const doc = mediaItems.find(m => m.media_type === 'document' && m.category === op.category)
                if (doc && doc.file_url) {
                    const pathParts = doc.file_url.split('/vehicle-files/')
                    if (pathParts.length > 1) {
                        try { await supabase.storage.from('vehicle-files').remove([decodeURIComponent(pathParts[1])]) } catch { /* best effort */ }
                    }
                }
                await supabase.from('vehicle_media').delete().eq('vehicle_id', selectedVehicle.id).eq('media_type', 'document').eq('category', op.category)
            }
        }

        // Photos.
        for (const item of pendingPhotoRemovals) {
            const pathParts = item.file_url.split('/vehicle-files/')
            if (pathParts.length > 1) {
                try { await supabase.storage.from('vehicle-files').remove([decodeURIComponent(pathParts[1])]) } catch { /* best effort */ }
            }
            await supabase.from('vehicle_media').delete().eq('id', item.id)
        }

        // Status override staged within the session.
        if (stagedStatus && stagedStatus !== selectedVehicle.status) {
            await handleStatusOverride(selectedVehicle.id, stagedStatus)
        }

        if (commitAssignmentsRef.current) await commitAssignmentsRef.current()

        clearStaged()
        setEditMode(false)
        setShowSaveDiscard(false)
        await fetchAllData()
        if (selectedVehicle) await fetchMedia(selectedVehicle.id)
        showToast('Changes saved.', 'success')
    }

    function handleDiscardChanges() {
        clearStaged()
        setEditMode(false)
        setShowSaveDiscard(false)
        if (resetAssignmentsRef.current) resetAssignmentsRef.current()
        if (selectedVehicle) fetchMedia(selectedVehicle.id)
        showToast('Changes discarded.', 'success')
    }

    function requestPermanentDelete(vehicleId: string, plate: string) {
        setConfirmModal({
            title: 'Permanently Delete Vehicle',
            message: `This permanently erases ${plate} and ALL of its photos & documents from storage. This cannot be undone.`,
            confirmText: 'Delete Forever',
            confirmVariant: 'danger',
            onConfirm: () => executePermanentDelete(vehicleId),
        })
    }

    async function executePermanentDelete(vehicleId: string) {
        setConfirmModal(null)
        try {
            const { data: media } = await supabase.from('vehicle_media').select('*').eq('vehicle_id', vehicleId)

            const storagePaths: string[] = []
            for (const item of media || []) {
                if (item.file_url) {
                    const url = new URL(item.file_url)
                    const marker = '/storage/v1/object/public/vehicle-files/'
                    const idx = url.pathname.indexOf(marker)
                    if (idx !== -1) storagePaths.push(url.pathname.slice(idx + marker.length))
                }
            }

            if (storagePaths.length) {
                await supabase.storage.from('vehicle-files').remove(storagePaths)
            }

            await supabase.from('vehicle_media').delete().eq('vehicle_id', vehicleId)
            const { data: deletedRows, error: deleteError } = await supabase
                .from('vehicles')
                .delete()
                .eq('id', vehicleId)
                .select('id')
            if (deleteError) throw deleteError
            if (!deletedRows || deletedRows.length === 0) {
                showToast('No vehicle row was removed — the database delete policy (RLS) is blocking it. Run the SQL fix in Supabase (see Admin note).', 'error')
                await fetchDeletedVehicles()
                return
            }
            showToast('Vehicle permanently deleted.', 'success')
            await fetchDeletedVehicles()
        } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to delete vehicle', 'error')
        }
    }

    async function handleDownload(url: string, title: string) {
        try {
            showToast('Preparing download...', 'success')
            const res = await fetch(url)
            const blob = await res.blob()
            const blobUrl = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = blobUrl
            a.download = `${title.toLowerCase().replace(/[^a-z0-9]/g, '_')}`
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
            URL.revokeObjectURL(blobUrl)
        } catch {
            window.open(url, '_blank')
        }
    }

    function openPhaseGallery(phase: 'photo_before' | 'photo_after', clickedUrl: string) {
        const items = mediaItems
            .filter(m => m.media_type === phase)
            .map(m => ({
                url: m.file_url,
                title: `${selectedVehicle?.plate_number ?? ''} - ${PHOTO_CATEGORIES.find(c => c.key === m.category)?.label ?? m.category} (${phase === 'photo_before' ? 'Before' : 'After'})`,
            }))
        setPreviewMedia({ items, index: Math.max(0, items.findIndex(it => it.url === clickedUrl)) })
    }

    function openAdditionalGallery(clickedUrl: string) {
        const items = mediaItems
            .filter(m => m.media_type === 'photo_additional')
            .map(m => ({
                url: m.file_url,
                title: `${selectedVehicle?.plate_number ?? ''} - ${m.category.replace(/^extra_/, '').replace(/_[0-9a-f]{8}$/i, '').replace(/_/g, ' ')} (Additional)`,
            }))
        setPreviewMedia({ items, index: Math.max(0, items.findIndex(it => it.url === clickedUrl)) })
    }

    const filteredUsers = users.filter(u => userRoleFilter === 'all' || u.role === userRoleFilter)

    // ---- Central Overview computed stats ----
    const roleCounts = {
        admin: users.filter(u => u.role === 'admin').length,
        manager: users.filter(u => u.role === 'manager').length,
        front_desk: users.filter(u => u.role === 'front_desk').length,
        technician: users.filter(u => u.role === 'technician').length,
        third_party: users.filter(u => u.role === 'technician' && u.technician_type === 'third_party').length,
    }
    const fleetStats = {
        total: vehicles.length,
        in_repair: vehicles.filter(v => v.status === 'in_repair').length,
        pending_photos: vehicles.filter(v => v.status === 'pending_before_photos' || v.status === 'pending_after_photos').length,
        completed: vehicles.filter(v => v.status === 'completed').length,
    }
    const maxRoleCount = Math.max(1, ...Object.values(roleCounts).slice(0, 4))
    const companyRows = companies.map(c => {
        const cVehicles = vehicles.filter(v => v.company_id === c.id)
        const cUsers = users.filter(u => u.company_id === c.id)
        const intake = cVehicles.reduce((a, v) => a + Number(v.intake_cost || 0), 0)
        const repair = cVehicles.reduce((a, v) => a + Number(v.repair_cost || 0), 0)
        const market = cVehicles.reduce((a, v) => a + Number(v.market_value || 0), 0)
        const manager = cUsers.find(u => u.role === 'manager')
        return {
            id: c.id,
            name: c.name,
            staff: cUsers.length,
            technicians: cUsers.filter(u => u.role === 'technician').length,
            thirdParty: cUsers.filter(u => u.role === 'technician' && u.technician_type === 'third_party').length,
            vehicles: cVehicles.length,
            inRepair: cVehicles.filter(v => v.status === 'in_repair').length,
            pendingBefore: cVehicles.filter(v => v.status === 'pending_before_photos').length,
            pendingAfter: cVehicles.filter(v => v.status === 'pending_after_photos').length,
            completed: cVehicles.filter(v => v.status === 'completed').length,
            intake,
            repair,
            market,
            profit: market - (intake + repair),
            managerName: manager?.full_name || '—',
        }
    })

    const tabCounts: Record<string, number> = {
        overview: companies.length,
        vehicles: vehicles.length,
        users: users.length,
        companies: companies.length,
        banks: banks.length,
        scanlogs: scanLogs.length,
        trash: deletedVehicles.length,
    }

    const adminStage = selectedVehicle ? getPhotoStageRules(selectedVehicle.status) : null
    const adminShowBefore = adminStage?.before !== 'hidden'
    const adminShowAfter = adminStage?.after !== 'hidden'
    const adminShowAdditional = adminStage?.additional !== 'hidden'

    // Impersonation: "Log in as this user" from the Users section.
    // The admin's current session is backed up first, then a server-minted
    // magic-link token swaps this browser onto the target user's session.
    // The fixed "Viewing as …" banner in the app shell offers one-click restore.
    async function handleImpersonateUser(u: UserProfile) {
        try {
            setImpersonatingUserId(u.id)
            const { data: sessionData } = await supabase.auth.getSession()
            const session = sessionData.session
            if (!session) {
                setToast({ message: 'No active session to restore from. Please sign in again.', type: 'error' })
                return
            }
            window.localStorage.setItem('vms_impersonate_backup', JSON.stringify({
                access_token: session.access_token,
                refresh_token: session.refresh_token,
            }))

            const res = await fetch('/api/impersonate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: u.id }),
            })
            const json = await res.json().catch(() => ({ message: 'Invalid server response' }))
            if (!res.ok || !json?.token_hash) {
                setToast({ message: json?.message || 'Impersonation failed.', type: 'error' })
                return
            }

            const { error } = await supabase.auth.verifyOtp({ type: 'magiclink', token_hash: json.token_hash })
            if (error) {
                setToast({ message: error.message, type: 'error' })
                return
            }

            window.localStorage.setItem('vms_impersonating', '1')
            window.localStorage.setItem('vms_impersonating_user', u.full_name || u.username || u.email || 'User')
            window.location.href = '/'
        } catch (err) {
            setToast({ message: err instanceof Error ? err.message : 'Impersonation failed.', type: 'error' })
        } finally {
            setImpersonatingUserId(null)
        }
    }

    return (
        <div className={`min-h-screen relative selection:bg-purple-500 selection:text-white ${isDark ? 'bg-slate-900 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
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

            {/* Enter Edit Mode confirm — same flow as the manager detail view */}
            {showEnterEdit && (
                <ConfirmModal
                    title="Enter Edit Mode?"
                    message="You can edit price, documents, photos, and third-party technicians. Changes are staged and only saved when you confirm Save."
                    confirmText="Start Editing"
                    confirmVariant="success"
                    onConfirm={() => { setShowEnterEdit(false); setEditMode(true) }}
                    onCancel={() => setShowEnterEdit(false)}
                    isDark={isDark}
                />
            )}

            {/* Save / Discard confirm — same modal as the manager detail view */}
            {showSaveDiscard && (
                <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
                    <div className={`border rounded-3xl shadow-2xl max-w-sm w-full p-6 ${isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`}>
                        <h3 className="text-lg font-extrabold mb-1">💾 Save Changes?</h3>
                        <p className={`text-xs mb-5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Apply your staged changes to this vehicle, or discard them? Unsaved changes will be lost.</p>
                        <div className="flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={handleDiscardChanges}
                                className={`px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer border ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                            >
                                Discard Changes
                            </button>
                            <button
                                type="button"
                                onClick={handleSaveChanges}
                                className="px-6 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shadow-lg shadow-emerald-500/20"
                            >
                                Save Changes
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <PreviewModal preview={previewMedia} onClose={() => setPreviewMedia(null)} onDownload={handleDownload} onNavigate={(index) => setPreviewMedia(prev => (prev ? { ...prev, index } : prev))} isDark={isDark} />

            {/* Customize Sections Modal */}
            {customizeOpen && (
                <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                    <div className={`border rounded-3xl shadow-2xl max-w-md w-full p-6 ${isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`}>
                        <div className="flex items-center justify-between gap-3 mb-1">
                            <h3 className="text-base font-extrabold">⚙️ Customize Sections</h3>
                            <button
                                onClick={() => setCustomizeOpen(false)}
                                className={`shrink-0 rounded-full w-8 h-8 flex items-center justify-center font-bold text-lg transition-colors cursor-pointer ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}`}
                            >
                                &times;
                            </button>
                        </div>
                        <p className={`text-xs mb-4 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Reorder or hide sections in your Admin Hub. Changes save automatically.</p>

                        <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
                            {sectionOrder.map((key, idx) => {
                                const tab = TABS.find(t => t.key === key)!
                                const hidden = hiddenSections.includes(key)
                                const isFirst = idx === 0
                                const isLast = idx === sectionOrder.length - 1
                                return (
                                    <div key={key} className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition-opacity ${hidden ? 'opacity-45' : ''} ${isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'}`}>
                                        <span className="flex items-center gap-2 text-sm font-bold min-w-0 truncate">
                                            <span className="text-base leading-none shrink-0">{tab.icon}</span>
                                            <span className="truncate">{tab.short}</span>
                                            {hidden && <span className={`shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded-md ${isDark ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-500'}`}>Hidden</span>}
                                        </span>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                                onClick={() => moveSection(key, -1)}
                                                disabled={isFirst}
                                                title="Move up"
                                                className={`w-8 h-8 rounded-lg text-sm font-black transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'}`}
                                            >
                                                ↑
                                            </button>
                                            <button
                                                onClick={() => moveSection(key, 1)}
                                                disabled={isLast}
                                                title="Move down"
                                                className={`w-8 h-8 rounded-lg text-sm font-black transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'}`}
                                            >
                                                ↓
                                            </button>
                                            <button
                                                onClick={() => toggleSectionHidden(key)}
                                                title={hidden ? 'Show section' : 'Hide section'}
                                                className={`px-3 h-8 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${hidden
                                                    ? (isDark ? 'bg-purple-950 text-purple-300 hover:bg-purple-900 border border-purple-800' : 'bg-purple-50 text-purple-600 hover:bg-purple-100 border border-purple-200')
                                                    : (isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-slate-100 hover:bg-slate-200 text-slate-600')}`}
                                            >
                                                {hidden ? '👁 Show' : '🙈 Hide'}
                                            </button>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>

                        <div className={`flex items-center justify-between gap-3 pt-5 border-t mt-4 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                            <button
                                onClick={resetSectionLayout}
                                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}`}
                            >
                                ↺ Reset to default
                            </button>
                            <button
                                onClick={() => setCustomizeOpen(false)}
                                className="px-5 py-2 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white transition-colors cursor-pointer shadow-md"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Add Staff User Modal */}
            {showUserModal && (
                <StaffUserModal
                    isDark={isDark}
                    companies={companies.map(c => ({ id: c.id, name: c.name }))}
                    allowRoles={['admin', 'manager', 'front_desk', 'technician']}
                    onSubmit={handleCreateStaffUser}
                    onClose={() => setShowUserModal(false)}
                />
            )}

            {/* Admin Edit Staff Modal — details, role, company, password */}
            {editingUser && (
                <StaffEditModal
                    isDark={isDark}
                    user={editingUser}
                    title="Edit Staff Account"
                    subtitle="Update details, role, company, and credentials."
                    allowRoles={['admin', 'manager', 'front_desk', 'technician']}
                    companies={companies.map(c => ({ id: c.id, name: c.name }))}
                    showCompany
                    onSubmit={handleEditStaffUser}
                    onClose={() => setEditingUser(null)}
                />
            )}

            {/* Edit Vehicle Modal — in edit mode this stages; outside an edit
                session it would persist directly, but the header button is only
                shown while editing, so it always stages. */}
            {editingVehicle && (
                <VehicleEditModal
                    key={editingVehicle.id}
                    vehicle={editingVehicle}
                    isDark={isDark}
                    onClose={() => setEditingVehicle(null)}
                    onSave={stageVehicleEdit}
                />
            )}

            <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
                {/* Section picker header — customizable layout */}
                <div className="mb-3 flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Admin Hub Sections</span>
                    <button
                        type="button"
                        onClick={() => setCustomizeOpen(true)}
                        className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors ${isDark ? 'bg-slate-900 hover:bg-slate-800 text-purple-300 border-slate-700' : 'bg-white hover:bg-slate-50 text-purple-600 border-slate-200'}`}
                    >
                        ⚙️ Customize
                    </button>
                </div>

                {/* Section picker — compact cards, click to expand (accordion) */}
                <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-2.5">
                    {visibleTabs.map((key) => {
                        const tab = TABS.find(t => t.key === key)!
                        const open = activeTab === tab.key && !collapsed
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => {
                                    if (activeTab === tab.key) {
                                        setCollapsed(!collapsed)
                                    } else {
                                        setActiveTab(tab.key)
                                        setCollapsed(false)
                                        setSelectedVehicle(null)
                                    }
                                }}
                                className={`group rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                                    open
                                        ? 'bg-purple-600 border-purple-500 text-white shadow-md'
                                        : isDark
                                            ? 'bg-slate-900 border-slate-700 hover:border-purple-500 text-slate-200'
                                            : 'bg-white border-slate-200 hover:border-purple-400 text-slate-700 shadow-sm'
                                }`}
                                title={`${tab.icon} ${tab.title} — click to expand`}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-base leading-none shrink-0">{tab.icon}</span>
                                        <span className="text-[13px] font-extrabold truncate">{tab.short}</span>
                                    </span>
                                    <span className={`text-[10px] font-bold rounded-md px-1.5 py-0.5 shrink-0 ${open ? 'bg-white/20 text-white' : isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-500'}`}>{tabCounts[tab.key]}</span>
                                </div>
                                <div className={`mt-1.5 flex items-center justify-between text-[10px] font-semibold ${open ? 'text-purple-100' : isDark ? 'text-slate-400' : 'text-slate-400'}`}>
                                    <span className="truncate">{open ? 'Click to collapse' : 'Click to expand'}</span>
                                    <span className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}>▾</span>
                                </div>
                            </button>
                        )
                    })}
                </div>

                {collapsed ? (
                    <div className={`rounded-2xl border-2 border-dashed px-6 py-12 text-center text-xs font-semibold ${isDark ? 'border-slate-700 text-slate-500' : 'border-slate-200 text-slate-400'}`}>
                        All sections are collapsed. Click a card above to open its contents.
                    </div>
                ) : (
                    <>
                {/* TAB 0: CENTRAL OVERVIEW */}
                {activeTab === 'overview' && (
                    <div>
                        <SectionHeading
                            isDark={isDark}
                            title="Central Command Overview"
                            subtitle="Cross-company supervision — every role, every company, every vehicle under one roof."
                        />

                        {/* Operational KPI strip */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                            {[
                                { label: 'Total Vehicles', value: fleetStats.total, icon: '🚗', color: 'text-blue-400' },
                                { label: 'In Repair', value: fleetStats.in_repair, icon: '🔧', color: 'text-amber-400' },
                                { label: 'Pending Photos', value: fleetStats.pending_photos, icon: '📷', color: 'text-rose-400' },
                                { label: 'Completed', value: fleetStats.completed, icon: '✅', color: 'text-emerald-400' },
                            ].map((s) => (
                                <Card key={s.label} isDark={isDark} className="p-5 shadow-lg">
                                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">{s.label}</p>
                                    <p className={`text-xl font-black ${s.color}`}>{s.icon} {s.value}</p>
                                </Card>
                            ))}
                        </div>

                        {/* Quick actions + Role distribution */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
                            <Card isDark={isDark} className="p-6 shadow-lg">
                                <h3 className={`text-sm font-black tracking-tight mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>👥 Role Distribution</h3>
                                <div className="space-y-3">
                                    {[
                                        { label: 'Administrators', value: roleCounts.admin, color: 'bg-purple-500' },
                                        { label: 'Managers', value: roleCounts.manager, color: 'bg-blue-500' },
                                        { label: 'Front Desk', value: roleCounts.front_desk, color: 'bg-emerald-500' },
                                        { label: 'In-House Technicians', value: roleCounts.technician - roleCounts.third_party, color: 'bg-amber-500' },
                                        { label: 'Third-Party Technicians', value: roleCounts.third_party, color: 'bg-rose-500' },
                                    ].map((r) => (
                                        <div key={r.label}>
                                            <div className="flex justify-between items-baseline mb-1">
                                                <span className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{r.label}</span>
                                                <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{r.value}</span>
                                            </div>
                                            <div className={`h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                                                <div className={`h-full rounded-full ${r.color}`} style={{ width: `${(r.value / maxRoleCount) * 100}%` }} />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </Card>

                            <Card isDark={isDark} className="p-6 shadow-lg flex flex-col">
                                <h3 className={`text-sm font-black tracking-tight mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>⚡ Central Actions</h3>
                                <div className="grid grid-cols-2 gap-3">
                                    <button onClick={() => setActiveTab('users')} className={`px-4 py-3.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer text-left ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'}`}>
                                        👥 Manage All Staff<br /><span className={`text-[10px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Every role, every company</span>
                                    </button>
                                    <button onClick={() => setActiveTab('companies')} className={`px-4 py-3.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer text-left ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'}`}>
                                        🏢 Companies<br /><span className={`text-[10px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{companies.length} registered</span>
                                    </button>
                                    <button onClick={() => setActiveTab('vehicles')} className={`px-4 py-3.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer text-left ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'}`}>
                                        🚗 Fleet Registry<br /><span className={`text-[10px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{fleetStats.total} vehicles across all companies</span>
                                    </button>
                                    <button onClick={() => setActiveTab('trash')} className={`px-4 py-3.5 rounded-2xl text-xs font-bold border transition-all cursor-pointer text-left ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'}`}>
                                        🗑️ Trash / Recovery<br /><span className={`text-[10px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{deletedVehicles.length} deleted vehicles</span>
                                    </button>
                                </div>
                                <div className={`mt-5 pt-4 border-t text-[11px] font-semibold ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                                    Total staff across all companies: <span className={`font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{users.length}</span> · Third-party specialists: <span className={`font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{roleCounts.third_party}</span>
                                </div>
                            </Card>
                        </div>

                        {/* Per-company breakdown */}
                        <h3 className={`text-sm font-black tracking-tight mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>🏢 Company Breakdown</h3>
                        {companyRows.length === 0 ? (
                            <EmptyState isDark={isDark} message="No companies exist yet. Create one in the Companies tab." />
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                {companyRows.map((row) => (
                                    <Card key={row.id} isDark={isDark} className="p-6 flex flex-col justify-between shadow-xl">
                                        <div>
                                            <div className="flex items-center justify-between gap-2 mb-4">
                                                <h4 className={`text-lg font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>🏢 {row.name}</h4>
                                                <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${isDark ? 'bg-purple-950 text-purple-300 border-purple-800/60' : 'bg-purple-50 text-purple-600 border-purple-200'}`}>
                                                    {row.vehicles} vehicle{row.vehicles === 1 ? '' : 's'}
                                                </span>
                                            </div>
                                            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs font-semibold mb-4">
                                                <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>👥 Staff: <span className={`font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{row.staff}</span></p>
                                                <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>🔧 Techs: <span className={`font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{row.technicians}</span></p>
                                                <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>🛠️ 3rd-Party: <span className={`font-black ${isDark ? 'text-rose-300' : 'text-rose-600'}`}>{row.thirdParty}</span></p>
                                                <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>🔧 In Repair: <span className={`font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{row.inRepair}</span></p>
                                                <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>📷 Pending Photos: <span className={`font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{row.pendingBefore + row.pendingAfter}</span></p>
                                                <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>✅ Completed: <span className={`font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{row.completed}</span></p>
                                            </div>
                                            <div className={`space-y-1 text-[11px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                <p>Intake: RM {row.intake.toLocaleString()} · Market: RM {row.market.toLocaleString()}</p>
                                                <p>Profit: <span className={`font-black ${row.profit >= 0 ? (isDark ? 'text-emerald-300' : 'text-emerald-600') : (isDark ? 'text-rose-300' : 'text-rose-600')}`}>RM {row.profit.toLocaleString()}</span></p>
                                                <p>👑 Manager: <span className={isDark ? 'text-purple-300' : 'text-purple-600'}>{row.managerName}</span></p>
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => { setActiveTab('users'); setUserRoleFilter('all') }}
                                            className="mt-4 w-full bg-purple-600 hover:bg-purple-500 text-white px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
                                        >
                                            Manage {row.name} Staff →
                                        </button>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* TAB 1: VEHICLES MANAGEMENT */}
                {activeTab === 'vehicles' && !selectedVehicle && (
                    <div>
                        <SectionHeading
                            isDark={isDark}
                            title="Vehicle Fleet Supervisory Registry"
                            subtitle="Click any vehicle to inspect financials, technician before/after photo evidence, and perform status overrides."
                        />

                        {loading ? (
                            <EmptyState isDark={isDark} message="Loading fleet database..." />
                        ) : vehicles.length === 0 ? (
                            <EmptyState isDark={isDark} message="No vehicles found in the master registry." />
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
                                placeholder="Search plate, model, VIN, panel, company…"
                            />
                            {filteredVehicles.length === 0 ? (
                                <EmptyState isDark={isDark} message="No vehicles match your search and filters." />
                            ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                {filteredVehicles.map((v) => (
                                    <Card
                                        key={v.id}
                                        isDark={isDark}
                                        onClick={() => selectVehicle(v)}
                                        className="p-6 cursor-pointer transition-all hover:shadow-xl flex flex-col justify-between hover:border-purple-500/80"
                                    >
                                        <div>
                                            <div className="flex justify-between items-start gap-2 mb-3">
                                                <h3 className={`text-lg font-black tracking-tight ${isDark ? 'text-white' : 'text-blue-950'}`}>{v.plate_number}</h3>
                                                <StatusBadge status={v.status} />
                                            </div>
                                            <p className={`text-xs font-semibold mb-3 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{v.make_model_year}</p>
                                            {v.companies?.name && (
                                                <span className={`inline-block mb-3 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${isDark ? 'bg-slate-900 text-purple-300 border-purple-800/60' : 'bg-purple-50 text-purple-600 border-purple-200'}`}>
                                                    🏢 {v.companies.name}
                                                </span>
                                            )}

                                            <div className="grid grid-cols-2 gap-2 mb-4">
                                                <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                                                    <p className="text-[10px] uppercase font-bold text-slate-400">Intake Cost</p>
                                                    <p className="text-xs font-black text-rose-400">RM {Number(v.intake_cost || 0).toLocaleString()}</p>
                                                </div>
                                                <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                                                    <p className="text-[10px] uppercase font-bold text-slate-400">Market Value</p>
                                                    <p className="text-xs font-black text-emerald-400">RM {Number(v.market_value || 0).toLocaleString()}</p>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                className="w-full bg-purple-600 hover:bg-purple-500 text-white py-2.5 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer flex items-center justify-center gap-1.5"
                                            >
                                                Inspect Case File &rarr;
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => { e.stopPropagation(); setEditMode(true); setSelectedVehicle(v); fetchMedia(v.id); }}
                                                className={`px-3 py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700' : 'bg-slate-100 hover:bg-slate-200 text-amber-700 border-slate-200'}`}
                                                title="Edit Vehicle"
                                            >
                                                ✏️
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => { e.stopPropagation(); handleSoftDelete(v.id, v.plate_number); }}
                                                className={`px-3 py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                                                title="Move to Trash"
                                            >
                                                🗑️
                                            </button>
                                        </div>
                                    </Card>
                                ))}
                            </div>
                            )}
                            </>
                        )}
                    </div>
                )}

                {/* VEHICLE DETAIL & EVIDENCE AUDIT INSPECTOR */}
                {activeTab === 'vehicles' && selectedVehicle && (
                    <div>
                        <button
                            onClick={() => {
                                if (editMode && hasStagedChanges()) setShowSaveDiscard(true)
                                else setSelectedVehicle(null)
                            }}
                            className={`mb-6 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer px-3.5 py-2 rounded-xl border w-fit shadow-xs ${isDark ? 'bg-slate-950 text-purple-400 hover:text-purple-300 border-slate-800' : 'bg-white text-purple-600 hover:text-purple-700 border-slate-200'}`}
                        >
                            &larr; Back to Fleet Registry
                        </button>

                        <Card isDark={isDark} className="p-5 sm:p-8 mb-8 shadow-xl">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                                <div>
                                    <div className="flex flex-wrap items-center gap-3">
                                        <h2 className="text-2xl sm:text-3xl font-black tracking-tight">{stagedVehicle?.plate_number || selectedVehicle.plate_number}</h2>
                                        <StatusBadge status={stagedStatus || selectedVehicle.status} />
                                    </div>
                                    <p className="text-xs font-semibold text-slate-400 mt-1">{(stagedVehicle?.make_model_year || selectedVehicle.make_model_year)} • VIN: {stagedVehicle?.chassis_number || selectedVehicle.chassis_number}</p>
                                    <p className="text-xs font-semibold text-slate-400 mt-1">Insurance: {(stagedVehicle?.insurance_panel ?? selectedVehicle.insurance_panel) || 'None'} • Bank: {(stagedVehicle?.bank_name ?? selectedVehicle.bank_name) || 'None'}</p>
                                    {isReleased(selectedVehicle.status) && (
                                        <p className={`text-[11px] font-bold mt-2 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                            🔒 Road Ready — view only. To make a correction, press Edit Details and change the status first.
                                        </p>
                                    )}
                                    {stagedVehicle && (
                                        <p className="text-[11px] font-bold uppercase tracking-wider mt-2 text-purple-400">
                                            ● Vehicle details staged — Intake RM {stagedVehicle.intake_cost.toLocaleString()} • Market RM {stagedVehicle.market_value.toLocaleString()} • Repair RM {stagedVehicle.repair_cost.toLocaleString()}
                                        </p>
                                    )}
                                    {stagedStatus && stagedStatus !== selectedVehicle.status && (
                                        <p className="text-[11px] font-bold uppercase tracking-wider mt-1 text-purple-400">
                                            ● Status change staged: {(STATUS_LABELS[stagedStatus] || stagedStatus).toUpperCase()}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
                                    {editMode ? (
                                        <button
                                            type="button"
                                            onClick={() => editMode ? (hasStagedChanges() ? setShowSaveDiscard(true) : handleSaveChanges()) : requestEnterEditMode()}
                                            className="px-4 py-2.5 rounded-2xl border text-xs font-bold transition-all shadow-md cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500"
                                        >
                                            💾 Save Changes
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={requestEnterEditMode}
                                            className="px-4 py-2.5 rounded-2xl border text-xs font-bold transition-all shadow-md cursor-pointer bg-blue-600 hover:bg-blue-500 text-white border-blue-500"
                                        >
                                            ✏️ Edit Details
                                        </button>
                                    )}
                                    {canEditDetails && (
                                        <button
                                            type="button"
                                            onClick={() => setEditingVehicle(selectedVehicle)}
                                            className="px-4 py-2.5 rounded-2xl border text-xs font-bold transition-all shadow-md cursor-pointer bg-amber-600 hover:bg-amber-500 text-white border-amber-500"
                                        >
                                            ✏️ Edit Vehicle
                                        </button>
                                    )}
                                    <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center gap-3 w-full md:w-auto ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                                        <span className="text-xs font-black uppercase text-purple-400">Admin Override Status:</span>
                                        <select
                                            value={stagedStatus || selectedVehicle.status}
                                            disabled={!editMode}
                                            onChange={(e) => {
                                                if (!editMode) return
                                                if (e.target.value === selectedVehicle.status) { setStagedStatus(null); return }
                                                setStagedStatus(e.target.value)
                                                showToast('Status change staged — confirm Save to apply.', 'success')
                                            }}
                                            className={`border rounded-xl p-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-800'}`}
                                        >
                                            <option value="intake">Intake</option>
                                            <option value="pending_before_photos">Pending Before Photos</option>
                                            <option value="in_repair">In Repair</option>
                                            <option value="pending_after_photos">Pending After Photos</option>
                                            <option value="completed">Completed</option>
                                            <option value="road_ready">Road Ready</option>
                                        </select>
                                    </div>
                                </div>
                            </div>
                        </Card>

                        <div className="space-y-8">
                            <div className={`rounded-3xl border p-6 sm:p-8 shadow-xl ${isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
                                <h3 className={`text-sm font-extrabold uppercase tracking-wider mb-6 pb-4 border-b ${isDark ? 'border-slate-800/50' : 'border-slate-200'}`}>
                                    Mandatory Documents ({mediaItems.filter(m => m.media_type === 'document').length}/4 Uploaded)
                                </h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                                    {DOCUMENT_CATEGORIES.map((cat) => {
                                        const doc = mediaItems.find(m => m.media_type === 'document' && m.category === cat)
                                        const queuedUpload = pendingDocOps.some(o => o.type === 'upload' && o.category === cat)
                                        const queuedRemove = pendingDocOps.some(o => o.type === 'remove' && o.category === cat)
                                        return (
                                            <div key={cat} className={`border rounded-2xl p-4 flex flex-col justify-between ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                                                <div>
                                                    <p className="text-xs font-extrabold uppercase tracking-wider mb-1">{adminDocumentLabel(cat)}</p>
                                                    <p className={`text-xs font-semibold mb-4 ${doc ? 'text-emerald-400' : 'text-slate-500'}`}>{doc ? '✓ Uploaded' : 'Missing'}</p>
                                                    {canEditDetails && queuedRemove && (
                                                        <p className="-mt-3 mb-3 text-[9px] font-bold uppercase tracking-wider text-rose-400">● Will be removed on save</p>
                                                    )}
                                                    {canEditDetails && queuedUpload && (
                                                        <p className="-mt-3 mb-3 text-[9px] font-bold uppercase tracking-wider text-purple-400">● Queued — upload on save</p>
                                                    )}
                                                </div>
                                                {doc ? (
                                                    <div className="flex gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => setPreviewMedia({ items: [{ url: doc.file_url, title: `${selectedVehicle.plate_number} - ${adminDocumentLabel(cat)}` }], index: 0 })}
                                                            className={`${canEditDetails ? 'w-1/2' : 'w-full'} text-center py-2 rounded-xl text-xs font-bold transition-colors border cursor-pointer ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-purple-300 border-slate-700' : 'bg-white hover:bg-slate-100 text-purple-600 border-slate-200'}`}
                                                        >
                                                            View Document
                                                        </button>
                                                        {canEditDetails && (
                                                            <button
                                                                type="button"
                                                                onClick={() => stageDocRemove(cat)}
                                                                className={`w-1/2 py-2 rounded-xl text-xs font-bold transition-colors border cursor-pointer ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                                                            >
                                                                Remove
                                                            </button>
                                                        )}
                                                    </div>
                                                ) : (
                                                    canEditDetails && (
                                                        <div>
                                                            <label htmlFor={`admin-file-${cat}`} className="w-full block text-center bg-blue-600 hover:bg-blue-500 text-white py-2 rounded-xl text-xs font-bold cursor-pointer shadow-md">
                                                                {uploadingCategory === cat ? 'Uploading…' : 'Upload File'}
                                                            </label>
                                                            <input id={`admin-file-${cat}`} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => handleFileSelect(e, cat)} />
                                                        </div>
                                                    )
                                                )}
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>

                            <div className={`rounded-3xl border p-6 sm:p-8 shadow-xl ${isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
                                <ThirdPartyAssignmentPanel
                                    isDark={isDark}
                                    vehicleId={selectedVehicle.id}
                                    vehiclePlate={selectedVehicle.plate_number}
                                    companyId={null}
                                    isAdmin
                                    readOnly={!canEditDetails}
                                    released={isReleased(selectedVehicle.status)}
                                    staged={canEditDetails}
                                    onCommitReady={(fn) => { commitAssignmentsRef.current = fn }}
                                    onResetReady={(fn) => { resetAssignmentsRef.current = fn }}
                                    showToast={showToast}
                                />
                            </div>

                            {adminShowBefore && (
                                <VehicleAuditGrid
                                    isDark={isDark}
                                    title={`Technician "Before" Photos (${mediaItems.filter(m => m.media_type === 'photo_before').length}/8 Captured)`}
                                    mediaItems={mediaItems}
                                    phase="before"
                                    vehiclePlate={selectedVehicle.plate_number}
                                    onView={(url) => openPhaseGallery('photo_before', url)}
                                    onRemove={canEditDetails ? requestRemovePhoto : undefined}
                                    pendingRemovalIds={canEditDetails ? pendingPhotoRemovals.map(p => p.id) : undefined}
                                />
                            )}

                            {adminShowAfter && (
                                <VehicleAuditGrid
                                    isDark={isDark}
                                    title={`Technician "After" Photos (${mediaItems.filter(m => m.media_type === 'photo_after').length}/8 Captured)`}
                                    mediaItems={mediaItems}
                                    phase="after"
                                    vehiclePlate={selectedVehicle.plate_number}
                                    onView={(url) => openPhaseGallery('photo_after', url)}
                                    onRemove={canEditDetails ? requestRemovePhoto : undefined}
                                    pendingRemovalIds={canEditDetails ? pendingPhotoRemovals.map(p => p.id) : undefined}
                                />
                            )}

                            {adminShowAdditional && (
                                <AdditionalPhotosGrid
                                    isDark={isDark}
                                    mediaItems={mediaItems}
                                    vehiclePlate={selectedVehicle.plate_number}
                                    onView={(url) => openAdditionalGallery(url)}
                                    onRemove={canEditDetails ? requestRemovePhoto : undefined}
                                    pendingRemovalIds={canEditDetails ? pendingPhotoRemovals.map(p => p.id) : undefined}
                                />
                            )}
                        </div>
                    </div>
                )}

                {/* TAB 2: USER & STAFF MANAGEMENT */}
                {activeTab === 'users' && (
                    <div>
                        <SectionHeading
                            isDark={isDark}
                            title="Staff Account & Role Governance"
                            subtitle="Register new staff, suspend accounts, change passwords, and monitor activity."
                            right={
                                <button
                                    onClick={() => setShowUserModal(true)}
                                    className="bg-purple-600 hover:bg-purple-500 text-white px-5 py-2.5 rounded-2xl text-xs font-bold shadow-lg transition-all cursor-pointer"
                                >
                                    + Register New Staff
                                </button>
                            }
                        />

                        <div className="flex flex-wrap gap-2 mb-6">
                            {ROLE_FILTERS.map((roleKey) => (
                                <button
                                    key={roleKey}
                                    onClick={() => setUserRoleFilter(roleKey)}
                                    className={`px-4 py-2 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer border ${userRoleFilter === roleKey
                                            ? 'bg-purple-600 text-white border-purple-500 shadow-md'
                                            : isDark ? 'bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                        }`}
                                >
                                    {roleKey.replace('_', ' ')} ({roleKey === 'all' ? users.length : users.filter(u => u.role === roleKey).length})
                                </button>
                            ))}
                        </div>

                        <div className="hidden md:block">
                        <ResponsiveTable isDark={isDark} minWidth="min-w-[760px]">
                            <thead>
                                <tr className={`border-b text-xs font-extrabold uppercase tracking-wider ${isDark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'}`}>
                                    <th className="p-4">Full Name & Username</th>
                                    <th className="p-4">Status</th>
                                    <th className="p-4">Role</th>
                                    <th className="p-4">Company</th>
                                    <th className="p-4">Last Login</th>
                                    <th className="p-4 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className={`divide-y text-xs font-medium ${isDark ? 'divide-slate-800 text-slate-300' : 'divide-slate-200 text-slate-700'}`}>
                                {filteredUsers.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="p-12 text-center text-slate-500">No staff accounts found matching this filter.</td>
                                    </tr>
                                ) : (
                                    filteredUsers.map((u) => (
                                        <tr key={u.id} className={`transition-colors ${isDark ? 'hover:bg-slate-900/50' : 'hover:bg-slate-50'}`}>
                                            <td className="p-4">
                                                <p className={`font-black text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>{u.full_name || 'N/A'}</p>
                                                <p className="text-slate-400 text-[11px] font-mono mt-0.5">@{u.username} {u.email ? `• ${u.email}` : ''}</p>
                                            </td>
                                            <td className="p-4">
                                                <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${u.is_suspended
                                                        ? 'bg-rose-950 text-rose-300 border-rose-800'
                                                        : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                                                    }`}>
                                                    {u.is_suspended ? 'Suspended' : 'Active'}
                                                </span>
                                            </td>
                                            <td className="p-4">
                                                <p className={`font-black text-xs capitalize ${isDark ? 'text-white' : 'text-slate-900'}`}>{ROLE_OPTIONS.find(r => r.value === u.role)?.label || u.role.replace('_', ' ')}</p>
                                                {u.role === 'technician' && (
                                                    <p className={`text-[10px] font-bold mt-0.5 ${isDark ? 'text-purple-300' : 'text-purple-600'}`}>
                                                        {u.technician_type === 'third_party' ? `3rd-Party • ${u.specialty || 'No specialty'}` : 'In-House'}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="p-4">
                                                {companies.length > 0 ? (
                                                    <select
                                                        value={u.company_id || ''}
                                                        onChange={(e) => handleUpdateUserCompany(u.id, e.target.value)}
                                                        className={`border rounded-xl p-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer ${isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-800'}`}
                                                    >
                                                        <option value="">— None —</option>
                                                        {companies.map((c) => (
                                                            <option key={c.id} value={c.id}>{c.name}</option>
                                                        ))}
                                                    </select>
                                                ) : (
                                                    <span className={`text-[11px] font-bold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                                        {u.companies?.name || '—'}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="p-4 text-slate-400 text-[11px]">
                                                {u.last_login ? new Date(u.last_login).toLocaleString() : 'Never logged in'}
                                            </td>
                                            <td className="p-4 text-right">
                                                <div className="flex flex-wrap gap-2 justify-end">
                                                    <button
                                                        onClick={() => setEditingUser(u)}
                                                        className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-purple-950 hover:bg-purple-900 text-purple-300 border-purple-800' : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'}`}
                                                        title="Edit all user details"
                                                    >
                                                        ✏️ Edit
                                                    </button>
                                                    <button
                                                        onClick={() => handleImpersonateUser(u)}
                                                        disabled={impersonatingUserId === u.id}
                                                        className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors disabled:opacity-50 ${isDark ? 'bg-sky-950 hover:bg-sky-900 text-sky-300 border-sky-800' : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'}`}
                                                        title="Log in as this user (admin impersonation)"
                                                    >
                                                        {impersonatingUserId === u.id ? '⏳ Switching…' : '👁 Log in as'}
                                                    </button>
                                                    <button
                                                        onClick={() => handleToggleSuspendUser(u.id, Boolean(u.is_suspended), u.full_name)}
                                                        className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${u.is_suspended
                                                                ? isDark ? 'bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border-emerald-800' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                                                : isDark ? 'bg-amber-950 hover:bg-amber-900 text-amber-300 border-amber-800' : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200'
                                                            }`}
                                                        title={u.is_suspended ? 'Reactivate Account' : 'Suspend Account'}
                                                    >
                                                        {u.is_suspended ? '🟢 Activate' : '🟡 Suspend'}
                                                    </button>
                                                    <button
                                                        onClick={() => handleDeleteUser(u.id, u.full_name)}
                                                        className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                                                        title="Remove Account"
                                                    >
                                                        🗑️
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </ResponsiveTable>
                        </div>

                        {/* Mobile card list */}
                        <div className="md:hidden space-y-3">
                            {filteredUsers.length === 0 ? (
                                <div className={`border rounded-2xl p-8 text-center text-xs font-semibold ${isDark ? 'border-slate-800 text-slate-500' : 'border-slate-200 text-slate-500'}`}>
                                    No staff accounts found matching this filter.
                                </div>
                            ) : (
                                filteredUsers.map((u) => (
                                    <div key={u.id} className={`border rounded-2xl p-4 flex flex-col gap-3 ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className={`font-black text-sm truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>{u.full_name || 'N/A'}</p>
                                                <p className={`text-[11px] font-mono truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>@{u.username} {u.email ? `• ${u.email}` : ''}</p>
                                            </div>
                                            <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${u.is_suspended
                                                    ? 'bg-rose-950 text-rose-300 border-rose-800'
                                                    : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                                                }`}>
                                                {u.is_suspended ? 'Suspended' : 'Active'}
                                            </span>
                                        </div>
                                        {companies.length > 0 ? (
                                            <select
                                                value={u.company_id || ''}
                                                onChange={(e) => handleUpdateUserCompany(u.id, e.target.value)}
                                                className={`w-full border rounded-xl p-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer ${isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-800'}`}
                                            >
                                                <option value="">🏢 — None —</option>
                                                {companies.map((c) => (
                                                    <option key={c.id} value={c.id}>🏢 {c.name}</option>
                                                ))}
                                            </select>
                                        ) : (
                                            <p className={`text-[11px] font-bold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>🏢 {u.companies?.name || '—'}</p>
                                        )}
                                        <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            Last login: {u.last_login ? new Date(u.last_login).toLocaleString() : 'Never logged in'}
                                        </p>
                                        <p className={`text-xs font-black capitalize ${isDark ? 'text-white' : 'text-slate-900'}`}>{ROLE_OPTIONS.find(r => r.value === u.role)?.label || u.role.replace('_', ' ')}</p>
                                        {u.role === 'technician' && (
                                            <p className={`text-[10px] font-bold ${isDark ? 'text-purple-300' : 'text-purple-600'}`}>
                                                {u.technician_type === 'third_party' ? `3rd-Party • ${u.specialty || 'No specialty'}` : 'In-House'}
                                            </p>
                                        )}
                                        <div className="flex flex-wrap gap-2">
                                            <button
                                                onClick={() => setEditingUser(u)}
                                                className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-purple-950 hover:bg-purple-900 text-purple-300 border-purple-800' : 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'}`}
                                                title="Edit all user details"
                                            >
                                                ✏️ Edit
                                            </button>
                                            <button
                                                onClick={() => handleImpersonateUser(u)}
                                                disabled={impersonatingUserId === u.id}
                                                className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors disabled:opacity-50 ${isDark ? 'bg-sky-950 hover:bg-sky-900 text-sky-300 border-sky-800' : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'}`}
                                                title="Log in as this user (admin impersonation)"
                                            >
                                                {impersonatingUserId === u.id ? '⏳ Switching…' : '👁 Log in as'}
                                            </button>
                                            <button
                                                onClick={() => handleToggleSuspendUser(u.id, Boolean(u.is_suspended), u.full_name)}
                                                className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${u.is_suspended
                                                        ? isDark ? 'bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border-emerald-800' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                                        : isDark ? 'bg-amber-950 hover:bg-amber-900 text-amber-300 border-amber-800' : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200'
                                                    }`}
                                                title={u.is_suspended ? 'Reactivate Account' : 'Suspend Account'}
                                            >
                                                {u.is_suspended ? '🟢 Activate' : '🟡 Suspend'}
                                            </button>
                                            <button
                                                onClick={() => handleDeleteUser(u.id, u.full_name)}
                                                className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                                                title="Remove Account"
                                            >
                                                🗑️
                                            </button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                )}

                {/* TAB 2.5: COMPANIES */}
                {activeTab === 'companies' && (
                    <div>
                        <SectionHeading
                            isDark={isDark}
                            title="Company Management"
                            subtitle="Create companies and assign managers. Each company's staff and vehicles are isolated from other companies."
                            right={
                                <div className="flex gap-2 w-full sm:w-auto">
                                    <input
                                        type="text"
                                        placeholder="New company name"
                                        value={newCompanyName}
                                        onChange={(e) => setNewCompanyName(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === 'Enter') handleCreateCompany() }}
                                        className={`w-full sm:w-56 border rounded-2xl px-4 py-2.5 text-xs font-bold focus:ring-2 focus:ring-purple-500 focus:outline-none ${isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-800'}`}
                                    />
                                    <button
                                        onClick={handleCreateCompany}
                                        className="bg-purple-600 hover:bg-purple-500 text-white px-4 py-2.5 rounded-2xl text-xs font-bold shadow-lg transition-all cursor-pointer"
                                    >
                                        + Add Company
                                    </button>
                                </div>
                            }
                        />

                        {companies.length === 0 ? (
                            <EmptyState isDark={isDark} message='No companies created yet. Click "+ Add Company" to create one, then assign a Manager to it.' />
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                {companies.map((c) => {
                                    const memberCount = users.filter(u => u.company_id === c.id).length
                                    const vehicleCount = vehicles.filter(v => v.company_id === c.id).length
                                    const manager = users.find(u => u.company_id === c.id && u.role === 'manager')
                                    return (
                                        <Card key={c.id} isDark={isDark} className="p-6 flex flex-col justify-between shadow-xl">
                                            <div>
                                                <h3 className={`text-lg font-black tracking-tight mb-3 ${isDark ? 'text-white' : 'text-slate-900'}`}>🏢 {c.name}</h3>
                                                <div className="space-y-1.5 text-xs font-semibold">
                                                    <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                                                        👥 {memberCount} staff member{memberCount === 1 ? '' : 's'}
                                                    </p>
                                                    <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                                                        🚗 {vehicleCount} active vehicle{vehicleCount === 1 ? '' : 's'}
                                                    </p>
                                                    <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                                                        👑 Manager: <span className={manager ? (isDark ? 'text-purple-300' : 'text-purple-600') : 'text-slate-500'}>
                                                            {manager ? manager.full_name : 'Not assigned yet'}
                                                        </span>
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex gap-2 mt-4">
                                                <button
                                                    onClick={() => setEditingCompany(c)}
                                                    className="flex-1 bg-purple-600 hover:bg-purple-500 text-white px-3 py-2.5 rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer"
                                                >
                                                    ✏️ Edit
                                                </button>
                                                <button
                                                    onClick={() => requestDeleteCompany(c)}
                                                    className={`flex-1 px-3 py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                                                >
                                                    🗑️ Delete
                                                </button>
                                            </div>
                                        </Card>
                                    )
                                })}
                            </div>
                        )}

                        {editingCompany && (
                            <CompanyNameModal
                                title={`Edit Company — ${editingCompany.name}`}
                                initialName={editingCompany.name}
                                isDark={isDark}
                                accent="purple"
                                onSave={handleSaveCompanyName}
                                onClose={() => setEditingCompany(null)}
                            />
                        )}

                        {deleteCompanyTarget && (
                            <ConfirmModal
                                isDark={isDark}
                                title="Delete Company?"
                                message={`Delete "${deleteCompanyTarget.name}"? Its banks & insurance panels will also be deleted, and its staff & vehicles will be unlinked (company becomes unassigned). This cannot be undone.`}
                                confirmText="Delete"
                                confirmVariant="danger"
                                onConfirm={confirmDeleteCompany}
                                onCancel={() => setDeleteCompanyTarget(null)}
                            />
                        )}
                    </div>
                )}

                {/* TAB 3: BANKS & INSURANCE — all companies, read-only */}
                {activeTab === 'banks' && (
                    <div>
                        <SectionHeading
                            isDark={isDark}
                            title="Panel Banks & Insurance — All Companies"
                            subtitle="Each company's manager decides their own panel banks and insurance panels. This view is read-only: every company's configuration at a glance."
                        />

                        <h3 className={`text-sm font-black tracking-tight mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>🏦 Panel Banks ({banks.length})</h3>
                        {banks.length === 0 ? (
                            <EmptyState isDark={isDark} message='No panel banks configured by any company yet. Managers can add banks from their own dashboard.' />
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 mb-10">
                                {banks.map((b) => (
                                    <Card key={b.id} isDark={isDark} className="p-6 shadow-xl">
                                        <div className="flex justify-between items-start gap-2 mb-3">
                                            <h3 className={`text-lg font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>{b.bank_name}</h3>
                                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border truncate max-w-[45%] ${isDark ? 'bg-purple-600/15 text-purple-300 border-purple-700/40' : 'bg-purple-50 text-purple-700 border-purple-200'}`}>
                                                🏢 {(b as AdminBankRow).companies?.name || 'Unassigned'}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-2 mb-4">
                                            <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase border ${b.accepts_ber ? 'bg-emerald-950 text-emerald-300 border-emerald-800/60' : isDark ? 'bg-slate-900 text-slate-500 border-slate-800' : 'bg-slate-100 text-slate-400 border-slate-200'}`}>
                                                {b.accepts_ber ? '✓ Accepts BER' : '✗ No BER'}
                                            </span>
                                            <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase border ${b.accepts_refinance ? 'bg-blue-950 text-blue-300 border-blue-800/60' : isDark ? 'bg-slate-900 text-slate-500 border-slate-800' : 'bg-slate-100 text-slate-400 border-slate-200'}`}>
                                                {b.accepts_refinance ? '✓ Accepts Refinance' : '✗ No Refinance'}
                                            </span>
                                        </div>
                                        <p className={`text-xs font-medium p-3 rounded-2xl border ${isDark ? 'bg-slate-900 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                                            {b.notes || 'No specific notes recorded.'}
                                        </p>
                                    </Card>
                                ))}
                            </div>
                        )}

                        <h3 className={`text-sm font-black tracking-tight mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>🛡️ Insurance Panels ({insurancePanels.length})</h3>
                        {insurancePanels.length === 0 ? (
                            <EmptyState isDark={isDark} message='No insurance panels configured by any company yet. Managers can add panels from their own dashboard.' />
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                {insurancePanels.map((p) => (
                                    <Card key={p.id} isDark={isDark} className="p-6 shadow-xl">
                                        <div className="flex justify-between items-start gap-2 mb-3">
                                            <div className="flex items-center gap-2">
                                                <span className="text-lg">🛡️</span>
                                                <h3 className={`text-lg font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>{p.name}</h3>
                                            </div>
                                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border truncate max-w-[45%] ${isDark ? 'bg-purple-600/15 text-purple-300 border-purple-700/40' : 'bg-purple-50 text-purple-700 border-purple-200'}`}>
                                                🏢 {p.companies?.name || 'Unassigned'}
                                            </span>
                                        </div>
                                        <p className={`text-xs font-medium p-3 rounded-2xl border ${isDark ? 'bg-slate-900 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                                            {p.notes || 'No specific notes recorded.'}
                                        </p>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* TAB 4: OCR SCAN SCORES */}
                {activeTab === 'scanlogs' && (
                    <div>
                        <SectionHeading
                            isDark={isDark}
                            title="OCR Scan Score Monitoring"
                            subtitle="Every grant scan that was saved with a vehicle, across all staff — watch the model score to judge if Gemini stays good enough."
                        />

                        {scanLogs.length === 0 ? (
                            <EmptyState isDark={isDark} message="No saved scans yet. Scans appear here once a vehicle is added from a scanned grant photo." />
                        ) : (
                            <>
                                <div className="hidden md:block">
                                    <ResponsiveTable isDark={isDark} minWidth="min-w-[640px]">
                                        <thead>
                                            <tr className={`border-b text-xs font-extrabold uppercase tracking-wider ${isDark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'}`}>
                                                <th className="p-4">Vehicle</th>
                                                <th className="p-4">Engine</th>
                                                <th className="p-4">Score</th>
                                                <th className="p-4">Fields</th>
                                                <th className="p-4">Scanned At</th>
                                            </tr>
                                        </thead>
                                        <tbody className={`divide-y text-xs font-medium ${isDark ? 'divide-slate-800 text-slate-300' : 'divide-slate-200 text-slate-700'}`}>
                                            {scanLogs.map((log, i) => (
                                                <tr key={log.ts + '-' + i} className={`transition-colors ${isDark ? 'hover:bg-slate-900/50' : 'hover:bg-slate-50'}`}>
                                                    <td className="p-4 font-black text-sm text-blue-400">{log.plate}</td>
                                                    <td className="p-4 font-mono">{log.model}</td>
                                                    <td className={`p-4 font-extrabold ${log.score >= 80 ? (isDark ? 'text-emerald-400' : 'text-emerald-600') : log.score >= 50 ? (isDark ? 'text-amber-400' : 'text-amber-600') : (isDark ? 'text-rose-400' : 'text-rose-600')}`}>
                                                        {log.score}/100
                                                    </td>
                                                    <td className="p-4">{log.filled}/{log.total}</td>
                                                    <td className="p-4 text-slate-400 text-[11px]">{log.ts ? new Date(log.ts).toLocaleString() : '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </ResponsiveTable>
                                </div>

                                {/* Mobile card list */}
                                <div className="md:hidden space-y-3">
                                    {scanLogs.map((log, i) => (
                                        <div key={log.ts + '-' + i} className={`border rounded-2xl p-4 flex flex-col gap-2 ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-sm font-black text-blue-400">{log.plate}</span>
                                                <span className={`text-sm font-extrabold ${log.score >= 80 ? (isDark ? 'text-emerald-400' : 'text-emerald-600') : log.score >= 50 ? (isDark ? 'text-amber-400' : 'text-amber-600') : (isDark ? 'text-rose-400' : 'text-rose-600')}`}>
                                                    {log.score}/100
                                                </span>
                                            </div>
                                            <div className={`text-xs space-y-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                <p className="font-mono">{log.model}</p>
                                                <p>{log.filled}/{log.total} fields filled</p>
                                                <p>{log.ts ? new Date(log.ts).toLocaleString() : '—'}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}

                        <p className={`text-[11px] font-semibold mt-6 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
                            Note: scans that were not saved with a vehicle are only kept in the scanning browser&apos;s local history (for testing), not in this list.
                        </p>
                    </div>
                )}

                {/* TAB 5: TRASH / RECOVERY */}
                {activeTab === 'trash' && (
                    <div>
                        <SectionHeading
                            isDark={isDark}
                            title="Archived / Deleted Vehicles"
                            subtitle="Restore accidentally deleted vehicle cases back into the active fleet registry."
                        />

                        {deletedVehicles.length === 0 ? (
                            <EmptyState isDark={isDark} message="Trash is completely empty." />
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                                {deletedVehicles.map((v) => (
                                    <Card key={v.id} isDark={isDark} className="p-6 flex flex-col justify-between">
                                        <div>
                                            <h3 className={`text-lg font-black tracking-tight mb-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>{v.plate_number}</h3>
                                            <p className={`text-xs font-semibold mb-4 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{v.make_model_year}</p>
                                        </div>
                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleRestoreVehicle(v.id)}
                                                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer"
                                            >
                                                Restore Vehicle &rarr;
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => requestPermanentDelete(v.id, v.plate_number)}
                                                className={`px-3 py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                                                title="Permanently Delete (cannot be undone)"
                                            >
                                                🗑️
                                            </button>
                                        </div>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </div>
                )}
                    </>
                )}
            </main>
        </div>
    )
}
