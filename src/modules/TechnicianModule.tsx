"use client"

import { useState, useEffect } from 'react'
import { createClient } from '@/utils/supabase/client'
import { addWatermarkToFile } from '@/utils/watermark'
import { errorMessage } from '@/lib/errors'
import { useTheme } from '@/lib/theme'
import { EXTRA_GROUP_LABELS, extraPhotoCategory, extraPhotoGroup, extraPhotoLabel, type ExtraPhotoGroup } from '@/lib/extraPhotos'
import { PHOTO_CATEGORIES } from '@/lib/photoCategories'
import { uniqueFileSuffix } from '@/lib/uploadUtils'
import { getPhotoStageRules, getStageTab, type PhotoGroupKey } from '@/lib/photoStages'
import { completeAssignment, type VehicleAssignment } from '@/services/assignmentService'
import Toast from '@/components/ui/Toast'
import ConfirmModal from '@/components/ui/ConfirmModal'
import PreviewModal from '@/components/ui/PreviewModal'
import PhotoThumb from '@/components/ui/PhotoThumb'
import Card from '@/components/ui/Card'
import Plate from '@/components/ui/Plate'
import { StagePanel } from '@/components/ui/StageProgress'
import VehicleTable from '@/components/ui/VehicleTable'
import SectionHeading from '@/components/ui/SectionHeading'
import EmptyState from '@/components/ui/EmptyState'
import VehicleToolbar from '@/components/ui/VehicleToolbar'
import { filterVehicles } from '@/lib/vehicleSearch'
import { setVehicleInUrl, vehicleFromUrl } from '@/lib/vehicleUrl'
import { applyVehicleFilters, DEFAULT_VEHICLE_FILTERS, type VehicleFilters } from '@/lib/vehicleFilters'
import { fileSrc } from '@/lib/fileAccess'
import { isReleased, viewOnlyMessage } from '@/lib/vehicleRules'
import { fetchVehicleStatus } from '@/services/vehicleService'
import PhotoEvidenceCell from '@/components/technician/PhotoEvidenceCell'
import Icon from '@/components/ui/Icon'

type Vehicle = {
    id: string
    plate_number: string
    chassis_number: string
    make_model_year: string
    status: string
    repair_cost: number
}

type MediaItem = {
    id: string
    category: string
    file_url: string
    media_type: string
    vehicle_id: string
}

type ToastState = { message: string; type: 'success' | 'error' } | null
type ConfirmState = {
    title: string
    message: string
    confirmText?: string
    confirmVariant?: 'primary' | 'danger' | 'success'
    onConfirm: () => void
} | null
type PreviewState = { items: { url: string; title: string }[]; index: number } | null

export default function TechnicianModule({ embedded = false }: { embedded?: boolean }) {
    const [vehicles, setVehicles] = useState<Vehicle[]>([])
    const [vehicleQuery, setVehicleQuery] = useState('')
    const [vehicleFilters, setVehicleFilters] = useState<VehicleFilters>(DEFAULT_VEHICLE_FILTERS)
    const filteredVehicles = applyVehicleFilters(filterVehicles(vehicles, vehicleQuery), vehicleFilters)
    const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null)
    const [mediaItems, setMediaItems] = useState<MediaItem[]>([])
    const [myAssignments, setMyAssignments] = useState<VehicleAssignment[]>([])
    const [assignmentPhotos, setAssignmentPhotos] = useState<Record<string, { id: string; file_url: string }[]>>({})
    const [loading, setLoading] = useState(true)

    // Modals & UI State
    const [uploadingKey, setUploadingKey] = useState<string | null>(null)
    const [toast, setToast] = useState<ToastState>(null)
    const [confirmModal, setConfirmModal] = useState<ConfirmState>(null)
    const [previewMedia, setPreviewMedia] = useState<PreviewState>(null)
    const [photoGroup, setPhotoGroup] = useState<PhotoGroupKey>('before')
    const { isDark } = useTheme()

    // Additional Evidence Photos State
    const [showLabelModal, setShowLabelModal] = useState(false)
    const [pendingAdditionalFile, setPendingAdditionalFile] = useState<File | null>(null)
    const [customPhotoLabel, setCustomPhotoLabel] = useState('')

    // User State
    const [currentUserId, setCurrentUserId] = useState<string | null>(null)

    // Technician profile: third-party techs get the assignments view.
    const [technicianType, setTechnicianType] = useState<string>('inhouse')
    const [specialty, setSpecialty] = useState<string | null>(null)

    const supabase = createClient()

    function openPhaseGallery(phase: 'photo_before' | 'photo_after', clickedUrl: string) {
        const items = mediaItems
            .filter(m => m.media_type === phase)
            .map(m => ({
                url: m.file_url,
                title: `${selectedVehicle?.plate_number ?? ''} - ${PHOTO_CATEGORIES.find(c => c.key === m.category)?.label ?? m.category} (${phase === 'photo_before' ? 'Before Repair' : 'After Repair'})`,
            }))
        setPreviewMedia({ items, index: Math.max(0, items.findIndex(it => it.url === clickedUrl)) })
    }

    function openExtraGallery(clickedUrl: string) {
        const items = activeExtraPhotos.map(item => ({
            url: item.file_url,
            title: `${selectedVehicle?.plate_number ?? ''} - ${extraPhotoLabel(item.category)} (${EXTRA_GROUP_LABELS[activeExtraGroup ?? 'additional']})`,
        }))
        setPreviewMedia({ items, index: Math.max(0, items.findIndex(it => it.url === clickedUrl)) })
    }

    function showToast(message: string, type: 'success' | 'error') {
        setToast({ message, type })
        setTimeout(() => setToast(null), 4000)
    }

    useEffect(() => {
        async function init() {
            try {
                const { data: { user }, error } = await supabase.auth.getUser()
                if (!user || error) {
                    window.location.href = '/login'
                    return
                }

                setCurrentUserId(user.id)

                const { data: userData } = await supabase
                    .from('users')
                    .select('role, full_name, username, company_id, technician_type, specialty')
                    .eq('id', user.id)
                    .single()

                if (!userData || (userData.role !== 'technician' && userData.role !== 'admin' && userData.role !== 'manager')) {
                    showToast('Access Denied: Technician / Manager / Admin only.', 'error')
                    setTimeout(() => { window.location.href = '/' }, 1500)
                    return
                }

                setTechnicianType(userData.technician_type || 'inhouse')
                setSpecialty(userData.specialty || null)

                if (userData.technician_type === 'third_party' && userData.role === 'technician') {
                    // Third-party technician: only vehicles assigned to them.
                    const { data: myAssignments, error: assignErr } = await supabase
                        .from('vehicle_assignments')
                        .select('*, vehicles(plate_number, make_model_year, status, company_id)')
                        .eq('technician_id', user.id)
                        .order('created_at', { ascending: false })

                    if (assignErr) {
                        if (assignErr.message.includes('vehicle_assignments')) {
                            console.warn('[TechnicianModule] vehicle_assignments table missing — assignments disabled until DB migration runs')
                        } else {
                            throw assignErr
                        }
                    } else {
                        setMyAssignments(myAssignments || [])
                        await hydrateAssignmentPhotos(myAssignments || [])
                    }
                    setLoading(false)
                    return
                }

                let queueQuery = supabase
                    .from('vehicles')
                    .select('*')
                    .in('status', ['pending_before_photos', 'in_repair', 'pending_after_photos', 'completed'])
                    .eq('is_deleted', false)

                if (userData.role !== 'admin') {
                    queueQuery = queueQuery.eq('company_id', userData.company_id || '')
                }

                const { data: list, error: fetchErr } = await queueQuery.order('created_at', { ascending: false })

                // company_id may not exist yet if the DB migration hasn't been run —
                // degrade to unscoped queue so existing technicians keep working.
                if (fetchErr && userData.role !== 'admin' && fetchErr.message.includes('company_id')) {
                    console.warn('[TechnicianModule] company_id column missing — company scoping disabled until DB migration runs')
                    const fallback = await supabase
                        .from('vehicles')
                        .select('*')
                        .in('status', ['pending_before_photos', 'in_repair', 'pending_after_photos', 'completed'])
                        .eq('is_deleted', false)
                        .order('created_at', { ascending: false })
                    if (!fallback.error) {
                        setVehicles(fallback.data || [])
                        setSelectedVehicle(vehicleFromUrl<Vehicle>(fallback.data || []))
                        setLoading(false)
                        return
                    }
                }

                if (fetchErr) throw fetchErr
                setVehicles(list || [])
                // Reopen the vehicle that was open before a refresh.
                setSelectedVehicle(vehicleFromUrl<Vehicle>(list || []))
            } catch (err) {
                showToast(errorMessage(err, 'Initialization failed'), 'error')
            } finally {
                setLoading(false)
            }
        }
        init()
    }, [])

    useEffect(() => {
        async function loadMedia() {
            if (selectedVehicle) {
                const { data } = await supabase.from('vehicle_media').select('*').eq('vehicle_id', selectedVehicle.id)
                setMediaItems(data || [])
            }
        }
        loadMedia()
        // Opening a vehicle must land on the tab its status calls for (the
        // verified behaviour); the tab is user-switchable afterwards, so it is
        // real UI state rather than a pure derivation of the status.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPhotoGroup(selectedVehicle ? getStageTab(selectedVehicle.status) : 'before')
    }, [selectedVehicle?.id])

    // When the vehicle advances stages in place (Start Repair / Finish Repair / Mark Complete),
    // follow it to the tab the new status needs.
    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (selectedVehicle) setPhotoGroup(getStageTab(selectedVehicle.status))
    }, [selectedVehicle?.status])

    function handlePhotoSelect(e: React.ChangeEvent<HTMLInputElement>, categoryKey: string, mediaType: 'photo_before' | 'photo_after') {
        const file = e.target.files?.[0]
        if (!file || !selectedVehicle) return

        if (file.size > 5 * 1024 * 1024) {
            showToast('File is too large. Max size is 5MB.', 'error')
            e.target.value = ''
            return
        }

        const catLabel = PHOTO_CATEGORIES.find(c => c.key === categoryKey)?.label || categoryKey
        const phaseLabel = mediaType === 'photo_before' ? 'Before Repair' : 'After Repair'

        setConfirmModal({
            title: 'Confirm Photo Upload',
            message: `Watermark and upload "${file.name}" for ${catLabel} (${phaseLabel})?`,
            confirmText: 'Upload Photo',
            confirmVariant: 'primary',
            onConfirm: () => executePhotoUpload(file, categoryKey, mediaType),
        })
        e.target.value = ''
    }

    function handleAdditionalPhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0]
        if (!file || !selectedVehicle) return

        if (file.size > 10 * 1024 * 1024) {
            showToast('Photo is too large. Maximum size is 10MB.', 'error')
            e.target.value = ''
            return
        }

        setPendingAdditionalFile(file)
        setCustomPhotoLabel('')
        setShowLabelModal(true)
        e.target.value = ''
    }

    function confirmAdditionalPhotoUpload() {
        if (!pendingAdditionalFile || !selectedVehicle) return
        setShowLabelModal(false)

        const group = activeExtraGroup ?? 'additional'
        const categoryKey = extraPhotoCategory(group, customPhotoLabel)

        setConfirmModal({
            title: `Upload ${EXTRA_GROUP_LABELS[group]} Photo`,
            message: `Watermark and upload this photo as "${extraPhotoLabel(categoryKey)}"?`,
            confirmText: 'Upload Photo',
            confirmVariant: 'primary',
            onConfirm: () => executePhotoUpload(pendingAdditionalFile, categoryKey, 'photo_additional'),
        })
        setPendingAdditionalFile(null)
    }

    async function executePhotoUpload(file: File, categoryKey: string, mediaType: 'photo_before' | 'photo_after' | 'photo_additional') {
        setConfirmModal(null)
        if (!selectedVehicle) return

        const uploadKey = `${mediaType}_${categoryKey}`
        setUploadingKey(uploadKey)
        showToast(`Watermarking & uploading photo...`, 'success')

        try {
            const phaseText = mediaType === 'photo_before' ? 'BEFORE' : mediaType === 'photo_after' ? 'AFTER' : extraPhotoGroup({ media_type: mediaType, category: categoryKey }) === 'repairing' ? 'REPAIRING' : 'EXTRA EVIDENCE'
            const watermarkText = `CONFIDENTIAL • ${selectedVehicle.plate_number} • ${categoryKey.toUpperCase()} • ${phaseText}`
            const fileToUpload = await addWatermarkToFile(file, watermarkText)

            // Mandatory angles replace the existing photo; additional evidence photos are additive.
            if (mediaType !== 'photo_additional') {
                const existing = mediaItems.find(m => m.media_type === mediaType && m.category === categoryKey)
                if (existing) {
                    await supabase.from('vehicle_media').delete().eq('id', existing.id)
                }
            }

            const fileExt = fileToUpload.name.split('.').pop()?.toLowerCase() || 'jpg'
            const path = `${selectedVehicle.id}/${mediaType}/${categoryKey}_${uniqueFileSuffix()}.${fileExt}`

            const { data: uploadData, error: uploadErr } = await supabase.storage
                .from('vehicle-files')
                .upload(path, fileToUpload, { cacheControl: '3600', upsert: true })

            if (uploadErr) throw uploadErr

            const { data: publicURLData } = supabase.storage.from('vehicle-files').getPublicUrl(uploadData.path)

            const { error: insertErr } = await supabase.from('vehicle_media').insert([{
                vehicle_id: selectedVehicle.id,
                media_type: mediaType,
                category: categoryKey,
                file_url: publicURLData.publicUrl,
                uploaded_by: currentUserId,
            }])
            if (insertErr) throw insertErr

            showToast('Photo uploaded successfully!', 'success')
            const { data: updatedMedia } = await supabase.from('vehicle_media').select('*').eq('vehicle_id', selectedVehicle.id)
            setMediaItems(updatedMedia || [])
        } catch (err) {
            showToast(errorMessage(err, 'Photo upload failed'), 'error')
        } finally {
            setUploadingKey(null)
        }
    }

    function handleRemovePhoto(item: MediaItem) {
        if (!selectedVehicle) return
        const phase = item.media_type === 'photo_before' ? 'before repair' : item.media_type === 'photo_after' ? 'after repair' : extraPhotoGroup(item) ?? 'additional'
        const catLabel = item.media_type === 'photo_additional'
            ? extraPhotoLabel(item.category)
            : (PHOTO_CATEGORIES.find(c => c.key === item.category)?.label || item.category)
        setConfirmModal({
            title: 'Remove Photo',
            message: `Remove the ${phase} "${catLabel}" photo for ${selectedVehicle.plate_number}? This cannot be undone.`,
            confirmText: 'Remove Photo',
            confirmVariant: 'danger',
            onConfirm: () => executeRemovePhoto(item),
        })
    }

    async function executeRemovePhoto(item: MediaItem) {
        setConfirmModal(null)
        try {
            // Resolve the storage path from the public URL, then delete the file and the DB record.
            const url = new URL(item.file_url)
            const marker = '/storage/v1/object/public/vehicle-files/'
            const idx = url.pathname.indexOf(marker)
            const storagePath = idx !== -1 ? url.pathname.slice(idx + marker.length) : null
            if (storagePath) {
                await supabase.storage.from('vehicle-files').remove([storagePath])
            }
            await supabase.from('vehicle_media').delete().eq('id', item.id)
            const { data: updatedMedia } = await supabase.from('vehicle_media').select('*').eq('vehicle_id', item.vehicle_id)
            setMediaItems(updatedMedia || [])
            showToast('Photo removed successfully!', 'success')
        } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to remove photo', 'error')
        }
    }

    const totalAngles = PHOTO_CATEGORIES.length
    const beforeCapturedAngles = PHOTO_CATEGORIES.filter(c => mediaItems.some(m => m.media_type === 'photo_before' && m.category === c.key)).length
    const afterCapturedAngles = PHOTO_CATEGORIES.filter(c => mediaItems.some(m => m.media_type === 'photo_after' && m.category === c.key)).length
    const additionalPhotos = mediaItems.filter(m => extraPhotoGroup(m) === 'additional')
    const repairingPhotos = mediaItems.filter(m => extraPhotoGroup(m) === 'repairing')
    const stage = selectedVehicle ? getPhotoStageRules(selectedVehicle.status) : null
    const beforeMode = stage?.before ?? 'readonly'
    const afterMode = stage?.after ?? 'readonly'
    const repairingMode = stage?.repairing ?? 'readonly'
    const additionalMode = stage?.additional ?? 'readonly'
    const showBeforeSection = beforeMode !== 'hidden'
    const showAfterSection = afterMode !== 'hidden'

    // Photo evidence tabs — one group at a time (same pattern as Front Desk)
    const photoGroups = [
        { key: 'before' as const, label: 'Before Repair', count: beforeCapturedAngles, total: totalAngles, shown: showBeforeSection },
        { key: 'repairing' as const, label: EXTRA_GROUP_LABELS.repairing, count: repairingPhotos.length, total: 0, shown: repairingMode !== 'hidden' },
        { key: 'after' as const, label: 'After Repair', count: afterCapturedAngles, total: totalAngles, shown: showAfterSection },
        { key: 'additional' as const, label: 'Additional', count: additionalPhotos.length, total: 0, shown: additionalMode !== 'hidden' },
    ].filter(g => g.shown)
    const activePhotoGroup = photoGroups.some(g => g.key === photoGroup) ? photoGroup : (photoGroups[0]?.key ?? null)
    const activeGroupMeta = photoGroups.find(g => g.key === activePhotoGroup)
    const activeGroupMode = activePhotoGroup === 'before' ? beforeMode : activePhotoGroup === 'after' ? afterMode : activePhotoGroup === 'repairing' ? repairingMode : additionalMode
    const activeExtraGroup: ExtraPhotoGroup | null = activePhotoGroup === 'repairing' || activePhotoGroup === 'additional' ? activePhotoGroup : null
    const activeExtraPhotos = activeExtraGroup === 'repairing' ? repairingPhotos : additionalPhotos

    function handleStartRepair() {
        if (!selectedVehicle) return
        const missing = totalAngles - beforeCapturedAngles
        const incomplete = missing > 0
        setConfirmModal({
            title: incomplete ? 'Photos Not Fully Submitted' : 'Start Repair',
            message: incomplete
                ? `Only ${beforeCapturedAngles}/${totalAngles} before repair photos taken — ${missing} angle(s) missing. Submit anyway and move ${selectedVehicle.plate_number} to Repairing? The evidence set will stay incomplete.`
                : `All ${totalAngles} before repair photos taken. Move ${selectedVehicle.plate_number} to Repairing?`,
            confirmText: incomplete ? 'Submit Anyway' : 'Start Repair',
            confirmVariant: incomplete ? 'danger' : 'success',
            onConfirm: async () => {
                setConfirmModal(null)
                try {
                    await supabase.from('vehicles').update({ status: 'in_repair' }).eq('id', selectedVehicle.id)
                    setSelectedVehicle({ ...selectedVehicle, status: 'in_repair' })
                    showToast(incomplete ? `Submitted with ${beforeCapturedAngles}/${totalAngles} before repair photos. Vehicle moved to Repairing.` : 'Vehicle moved to Repairing!', 'success')
                } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Failed to update status', 'error')
                }
            }
        })
    }

    function handleFinishRepair() {
        if (!selectedVehicle) return
        setConfirmModal({
            title: 'Finish Repair',
            message: `Mark ${selectedVehicle.plate_number} as repaired and move it to After Repair?`,
            confirmText: 'Finish Repair',
            confirmVariant: 'primary',
            onConfirm: async () => {
                setConfirmModal(null)
                try {
                    await supabase.from('vehicles').update({ status: 'pending_after_photos' }).eq('id', selectedVehicle.id)
                    setSelectedVehicle({ ...selectedVehicle, status: 'pending_after_photos' })
                    showToast('Vehicle moved to After Repair!', 'success')
                } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Failed to update status', 'error')
                }
            }
        })
    }

    function handleCompleteVehicle() {
        if (!selectedVehicle) return
        const missing = totalAngles - afterCapturedAngles
        const incomplete = missing > 0
        setConfirmModal({
            title: incomplete ? 'Photos Not Fully Submitted' : 'Mark Completed',
            message: incomplete
                ? `Only ${afterCapturedAngles}/${totalAngles} after repair photos taken — ${missing} angle(s) missing. Submit anyway and mark ${selectedVehicle.plate_number} as COMPLETED? The evidence set will stay incomplete.`
                : `All ${totalAngles} after repair photos taken. Mark ${selectedVehicle.plate_number} as COMPLETED?`,
            confirmText: incomplete ? 'Submit Anyway' : 'Mark Completed',
            confirmVariant: incomplete ? 'danger' : 'success',
            onConfirm: async () => {
                setConfirmModal(null)
                try {
                    await supabase.from('vehicles').update({ status: 'completed' }).eq('id', selectedVehicle.id)
                    setSelectedVehicle({ ...selectedVehicle, status: 'completed' })
                    showToast(incomplete ? `Submitted with ${afterCapturedAngles}/${totalAngles} after repair photos. Vehicle marked Completed.` : 'Vehicle marked as Completed!', 'success')
                } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Failed to update status', 'error')
                }
            }
        })
    }

    // What the bottom bar offers at each stage. While angles are missing it leads with
    // the next photo; moving on early stays possible and asks for confirmation.
    const nextAction =
        selectedVehicle?.status === 'pending_before_photos'
            ? { run: handleStartRepair, label: 'Start repair', complete: beforeCapturedAngles === totalAngles, early: `Start repair with ${beforeCapturedAngles} of ${totalAngles} photos` }
            : selectedVehicle?.status === 'in_repair'
              ? { run: handleFinishRepair, label: 'Finish repair', complete: true, early: '' }
              : selectedVehicle?.status === 'pending_after_photos'
                ? { run: handleCompleteVehicle, label: 'Mark completed', complete: afterCapturedAngles === totalAngles, early: `Complete with ${afterCapturedAngles} of ${totalAngles} photos` }
                : null
    const capturePhase = activeGroupMode === 'edit' && (activePhotoGroup === 'before' || activePhotoGroup === 'after') ? activePhotoGroup : null
    const nextAngle = capturePhase
        ? PHOTO_CATEGORIES.find(cat => !mediaItems.some(m => m.media_type === `photo_${capturePhase}` && m.category === cat.key))
        : undefined

    async function handleDownload(url: string, title: string) {
        try {
            const res = await fetch(url)
            const blob = await res.blob()
            const blobUrl = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = blobUrl
            a.download = title.replace(/[^a-z0-9]/gi, '_').toLowerCase()
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
            URL.revokeObjectURL(blobUrl)
        } catch {
            window.open(url, '_blank')
        }
    }

    // ---- Third-party technician handlers ----

    async function hydrateAssignmentPhotos(rows: VehicleAssignment[]) {
        const { data: mediaRows } = await supabase
            .from('vehicle_media')
            .select('id, vehicle_id, category, file_url')
            .eq('media_type', 'photo_additional')
        const grouped: Record<string, { id: string; file_url: string }[]> = {}
        for (const a of rows) {
            const token = a.id.slice(0, 8)
            grouped[a.id] = (mediaRows || [])
                .filter(m => (m.category || '').startsWith('extra_3p_') && (m.category || '').includes(token))
                .map(m => ({ id: m.id, file_url: m.file_url }))
        }
        setAssignmentPhotos(grouped)
    }

    async function reloadMyAssignments() {
        if (!currentUserId) return
        try {
            const { data } = await supabase
                .from('vehicle_assignments')
                .select('*, vehicles(plate_number, make_model_year, status, company_id)')
                .eq('technician_id', currentUserId)
                .order('created_at', { ascending: false })
            if (!data) return
            setMyAssignments(data)
            await hydrateAssignmentPhotos(data)
        } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to refresh assignments', 'error')
        }
    }

    // Re-reads the status, because this page can stay open after front desk releases the vehicle.
    async function assertNotReleased(assignment: VehicleAssignment) {
        const status = await fetchVehicleStatus(assignment.vehicle_id)
        if (!isReleased(status)) return
        await reloadMyAssignments()
        throw new Error(viewOnlyMessage(status))
    }

    async function handleThirdPartyUpload(assignment: VehicleAssignment, file: File | null) {
        if (!file || !currentUserId) return
        const uploadKey = `3p_${assignment.id}`
        setUploadingKey(uploadKey)
        try {
            await assertNotReleased(assignment)
            const plate = assignment.vehicles?.plate_number || 'VEHICLE'
            const slug = (specialty || 'work').replace(/[^a-z0-9]+/gi, '_').toLowerCase().replace(/^_+|_+$/g, '') || 'work'
            const watermarkText = `CONFIDENTIAL • ${plate} • ${(specialty || 'THIRD-PARTY').toUpperCase()}`
            const fileToUpload = await addWatermarkToFile(file, watermarkText)
            const fileExt = fileToUpload.name.split('.').pop()?.toLowerCase() || 'jpg'
            const path = `${assignment.vehicle_id}/photo_additional/extra_3p_${assignment.id.slice(0, 8)}_${slug}_${uniqueFileSuffix()}.${fileExt}`

            const { data: uploadData, error: uploadErr } = await supabase.storage
                .from('vehicle-files')
                .upload(path, fileToUpload, { cacheControl: '3600', upsert: true })
            if (uploadErr) throw uploadErr

            const { data: publicURLData } = supabase.storage.from('vehicle-files').getPublicUrl(uploadData.path)

            await supabase.from('vehicle_media').insert([{
                vehicle_id: assignment.vehicle_id,
                media_type: 'photo_additional',
                category: `extra_3p_${slug}_${assignment.id.slice(0, 8)}`,
                file_url: publicURLData.publicUrl,
                uploaded_by: currentUserId,
            }])

            showToast(`Photo uploaded to additional evidence for ${plate}!`, 'success')
            await reloadMyAssignments()
        } catch (err) {
            showToast(err instanceof Error ? err.message : 'Photo upload failed', 'error')
        } finally {
            setUploadingKey(null)
        }
    }

    function requestMarkAssignmentComplete(assignment: VehicleAssignment) {
        setConfirmModal({
            title: 'Mark Part Complete',
            message: `Mark your work on ${assignment.vehicles?.plate_number || 'this vehicle'} as complete? You can still upload photos afterwards.`,
            confirmText: 'Mark Complete',
            confirmVariant: 'success',
            onConfirm: async () => {
                setConfirmModal(null)
                try {
                    await assertNotReleased(assignment)
                    await completeAssignment(assignment.id)
                    showToast('Part marked complete!', 'success')
                    await reloadMyAssignments()
                } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Failed to mark complete', 'error')
                }
            }
        })
    }

    function requestRemoveThirdPartyPhoto(assignment: VehicleAssignment, photo: { id: string; file_url: string }) {
        setConfirmModal({
            title: 'Remove Work Photo',
            message: `Remove this work photo for ${assignment.vehicles?.plate_number || 'this vehicle'}? This cannot be undone. You can upload a replacement while the assignment is still pending.`,
            confirmText: 'Remove Photo',
            confirmVariant: 'danger',
            onConfirm: () => executeRemoveThirdPartyPhoto(assignment, photo),
        })
    }

    async function executeRemoveThirdPartyPhoto(assignment: VehicleAssignment, photo: { id: string; file_url: string }) {
        setConfirmModal(null)
        try {
            await assertNotReleased(assignment)
            const url = new URL(photo.file_url)
            const marker = '/storage/v1/object/public/vehicle-files/'
            const idx = url.pathname.indexOf(marker)
            const storagePath = idx !== -1 ? decodeURIComponent(url.pathname.slice(idx + marker.length)) : null
            if (storagePath) {
                await supabase.storage.from('vehicle-files').remove([storagePath])
            }
            const { error: deleteErr } = await supabase.from('vehicle_media').delete().eq('id', photo.id)
            if (deleteErr) throw deleteErr

            showToast('Work photo removed.', 'success')
            await reloadMyAssignments()
        } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to remove work photo', 'error')
        }
    }

    const bgClass = 'bg-background text-foreground'
    const innerCard = isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-zinc-50 border-zinc-200'

    return (
        <div className={`min-h-screen ${embedded ? '' : 'pb-24 lg:pb-0 '}transition-colors duration-200 ${bgClass}`}>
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
            <PreviewModal preview={previewMedia} onClose={() => setPreviewMedia(null)} onDownload={handleDownload} onNavigate={(index) => setPreviewMedia(prev => (prev ? { ...prev, index } : prev))} isDark={isDark} />

            {/* Custom Label Dialog Modal */}
            {showLabelModal && (
                <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                    <div className={`border rounded-xl shadow-xl max-w-sm w-full p-6 ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'}`}>
                        <h3 className={`text-base font-semibold mb-1 ${isDark ? 'text-white' : 'text-zinc-900'}`}>Label this photo</h3>
                        <p className={`text-[13px] mb-4 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>What does it show?</p>
                        <input
                            type="text"
                            value={customPhotoLabel}
                            onChange={(e) => setCustomPhotoLabel(e.target.value)}
                            aria-label="Photo label"
                            placeholder={activeExtraGroup === 'repairing' ? 'e.g. New bumper fitted' : 'e.g. Scratched bumper'}
                            className={`w-full border rounded-lg p-3 text-[13px] mb-6 focus:outline-none focus:ring-2 focus:ring-brand-500 ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-300 text-zinc-800'}`}
                        />
                        <div className="flex gap-3">
                            <button
                                onClick={() => setShowLabelModal(false)}
                                className={`w-1/2 py-2.5 rounded-lg text-[13px] font-semibold cursor-pointer border ${isDark ? 'text-zinc-300 bg-zinc-800 border-zinc-700' : 'text-zinc-600 bg-zinc-100 border-zinc-200'}`}
                            >
                                Cancel
                            </button>
                            <button
                                onClick={confirmAdditionalPhotoUpload}
                                className="w-1/2 py-2.5 rounded-lg text-[13px] font-semibold text-white bg-brand-600 hover:bg-brand-500 cursor-pointer"
                            >
                                Continue
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
                {technicianType === 'third_party' ? (
                    <div>
                        <SectionHeading
                            isDark={isDark}
                            title={`My jobs${specialty ? `: ${specialty}` : ''}`}
                            subtitle="Only vehicles assigned to you appear here. Add a photo of the finished work, then mark your part complete."
                        />

                        {myAssignments.length === 0 ? (
                            <EmptyState isDark={isDark} message="No vehicles have been assigned to you yet. The admin, manager, or front desk will assign you once they need your specialist work." />
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                {myAssignments.map((a) => {
                                    const done = a.status === 'completed'
                                    const locked = isReleased(a.vehicles?.status)
                                    const plate = a.vehicles?.plate_number || 'Unknown'
                                    return (
                                        <Card key={a.id} isDark={isDark} className="p-5 flex flex-col justify-between">
                                            <div>
                                                <div className="flex items-center justify-between gap-2 mb-2">
                                                    <h3><Plate value={plate} size="md" /></h3>
                                                    <span className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${done
                                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800'
                                                        : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800'
                                                        }`}>
                                                        {done ? 'Completed' : 'Pending'}
                                                    </span>
                                                </div>
                                                <p className={`text-[13px] font-medium mb-3 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>{a.vehicles?.make_model_year || '—'}</p>
                                                {a.specialty && (
                                                    <span className={`inline-block mb-3 px-2.5 py-1 rounded-md text-xs font-semibold border ${isDark ? 'bg-brand-950 text-brand-300 border-brand-800/60' : 'bg-brand-50 text-brand-600 border-brand-200'}`}>
                                                        <Icon name="wrench" /> {a.specialty}
                                                    </span>
                                                )}
                                                <p className={`text-xs mb-4 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                                                    {done && a.completed_at ? `Completed ${new Date(a.completed_at).toLocaleString()}` : `Assigned ${new Date(a.created_at).toLocaleString()}`}
                                                </p>
                                                {(assignmentPhotos[a.id] || []).length > 0 ? (
                                                    <div className="mb-3">
                                                        <div className="flex flex-wrap gap-2">
                                                            {(assignmentPhotos[a.id] || []).map((ph, idx) => (
                                                                <div key={ph.id} className="relative">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setPreviewMedia({
                                                                            items: (assignmentPhotos[a.id] || []).map((p, i) => ({
                                                                                url: p.file_url,
                                                                                title: `${plate} — ${specialty || 'work'} evidence ${i + 1}`,
                                                                            })),
                                                                            index: idx,
                                                                        })}
                                                                        title="View full photo"
                                                                        className={`block w-16 h-16 rounded-lg overflow-hidden border cursor-zoom-in hover:opacity-85 transition-opacity ${isDark ? 'border-zinc-700' : 'border-zinc-300'}`}
                                                                    >
                                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                        <img src={fileSrc(ph.file_url)} alt="Work evidence" className="w-full h-full object-cover" />
                                                                    </button>
                                                                    {!done && !locked && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => requestRemoveThirdPartyPhoto(a, ph)}
                                                                            aria-label="Remove work photo"
                                                                            title="Remove this photo"
                                                                            className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold leading-none flex items-center justify-center cursor-pointer"
                                                                        >
                                                                            <Icon name="close" />
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            ))}
                                                        </div>
                                                        <p className={`mt-1.5 text-xs font-semibold ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                                                            {assignmentPhotos[a.id].length} photo{assignmentPhotos[a.id].length > 1 ? 's' : ''} attached · tap to view
                                                        </p>
                                                    </div>
                                                ) : (
                                                    <p className={`mb-3 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${isDark ? 'border-amber-800 bg-amber-950/40 text-amber-300' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
                                                        {locked ? 'No work photo was attached' : 'Attach a work photo to enable completion'}
                                                    </p>
                                                )}
                                            </div>
                                            {locked ? (
                                                <p className="text-xs font-semibold text-zinc-500">
                                                    <Icon name="lock" /> {viewOnlyMessage(a.vehicles?.status)}
                                                </p>
                                            ) : (
                                                <div className="flex flex-wrap gap-2">
                                                    <label
                                                        htmlFor={`3p-upload-${a.id}`}
                                                        className={`flex-1 text-center px-3 py-2.5 rounded-lg text-[13px] font-semibold border cursor-pointer transition-colors ${isDark
                                                            ? 'bg-zinc-800 hover:bg-zinc-700 text-white border-zinc-700'
                                                            : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border-zinc-200'
                                                            }`}
                                                    >
                                                        {uploadingKey === `3p_${a.id}` ? 'Uploading…' : done ? 'Add Photo' : 'Upload Photo'}
                                                    </label>
                                                    <label
                                                        htmlFor={`3p-camera-${a.id}`}
                                                        className={`flex-1 text-center px-3 py-2.5 rounded-lg text-[13px] font-semibold border cursor-pointer transition-colors ${isDark
                                                            ? 'bg-brand-950 hover:bg-brand-900 text-brand-300 border-brand-800'
                                                            : 'bg-brand-50 hover:bg-brand-100 text-brand-600 border-brand-200'
                                                            }`}
                                                    >
                                                        <Icon name="camera" /> Take Photo
                                                    </label>
                                                    <input id={`3p-upload-${a.id}`} type="file" accept="image/*" className="hidden" onChange={(e) => handleThirdPartyUpload(a, e.target.files?.[0] || null)} />
                                                    <input id={`3p-camera-${a.id}`} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handleThirdPartyUpload(a, e.target.files?.[0] || null)} />
                                                    {!done && (
                                                        <button
                                                            onClick={() => requestMarkAssignmentComplete(a)}
                                                            disabled={(assignmentPhotos[a.id] || []).length === 0}
                                                            title={(assignmentPhotos[a.id] || []).length === 0 ? 'Upload at least one work photo first' : 'Mark your part complete'}
                                                            className={`w-full px-3 py-2.5 rounded-lg text-[13px] font-semibold transition-colors ${(assignmentPhotos[a.id] || []).length > 0
                                                                ? 'bg-brand-600 hover:bg-brand-500 text-white cursor-pointer'
                                                                : isDark ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed' : 'bg-zinc-200 text-zinc-500 dark:text-zinc-400 cursor-not-allowed'}`}
                                                        >
                                                            <Icon name="check" /> Mark Part Complete
                                                        </button>
                                                    )}
                                                    {done ? (
                                                        <p className={`w-full text-xs font-semibold mt-0.5 ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                                                            Completed — photos are locked. You can still add more evidence.
                                                        </p>
                                                    ) : (
                                                        <p className={`w-full text-xs font-semibold mt-0.5 ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                                                            Pending — upload or remove photos freely, then mark part complete.
                                                        </p>
                                                    )}
                                                </div>
                                            )}
                                        </Card>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                ) : selectedVehicle ? (
                    <div>
                        <button onClick={() => { setSelectedVehicle(null); setVehicleInUrl(null) }} className="-ml-1 mb-3 flex min-h-11 cursor-pointer items-center gap-1 text-[15px] text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white">
                            <Icon name="back" /> My jobs
                        </button>

                        <StagePanel status={selectedVehicle.status}>
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                            <h2><Plate value={selectedVehicle.plate_number} size="lg" /></h2>
                            <div className="min-w-0">
                                <p className="text-lg font-semibold leading-snug">{selectedVehicle.make_model_year}</p>
                                <p className="break-all text-sm text-zinc-600 dark:text-zinc-400">VIN {selectedVehicle.chassis_number}</p>
                            </div>
                        </div>
                        </StagePanel>

                        <div>
                            {/* Photo evidence — tabbed: Before / After / Additional, one group at a time */}
                            {photoGroups.length > 0 && (
                                <div className="space-y-5 pt-4">
                                    <div className="no-scrollbar flex gap-6 overflow-x-auto border-b border-zinc-200 dark:border-zinc-700">
                                        {photoGroups.map(g => (
                                            <button
                                                key={g.key}
                                                type="button"
                                                aria-pressed={activePhotoGroup === g.key}
                                                onClick={() => setPhotoGroup(g.key)}
                                                className={`min-h-11 shrink-0 cursor-pointer whitespace-nowrap border-b-2 text-[15px] ${activePhotoGroup === g.key ? 'border-brand-600 font-semibold dark:border-brand-400' : 'border-transparent text-zinc-600 dark:text-zinc-400'}`}
                                            >
                                                {g.label}{!g.total && g.count ? ` (${g.count})` : ''}
                                            </button>
                                        ))}
                                    </div>

                                    {activeGroupMeta && activeGroupMeta.total > 0 && (
                                        <div>
                                            <div className="flex items-baseline justify-between text-[15px]">
                                                <span className="font-semibold" data-testid="active-stage-badge">
                                                    {activeGroupMeta.label} photos{activeGroupMode === 'edit' ? '' : ' (view only)'}
                                                </span>
                                                <span className="tabular-nums">{activeGroupMeta.count} of {activeGroupMeta.total}</span>
                                            </div>
                                            <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
                                                <div className="h-full rounded-full bg-brand-600 transition-[width] dark:bg-brand-400" style={{ width: `${(activeGroupMeta.count / activeGroupMeta.total) * 100}%` }} />
                                            </div>
                                        </div>
                                    )}

                                    {(activePhotoGroup === 'before' || activePhotoGroup === 'after') && (
                                        <ul className="grid grid-cols-1 gap-x-12 rounded-xl border border-zinc-200 bg-white px-3 dark:border-zinc-800 dark:bg-zinc-900 sm:px-5 lg:grid-cols-2">
                                            {PHOTO_CATEGORIES.map((cat) => {
                                                const mediaType = activePhotoGroup === 'before' ? 'photo_before' : 'photo_after'
                                                const item = mediaItems.find(m => m.media_type === mediaType && m.category === cat.key)
                                                return (
                                                    <PhotoEvidenceCell
                                                        key={cat.key}
                                                        label={cat.label}
                                                        phase={activePhotoGroup}
                                                        isCaptured={!!item}
                                                        photoUrl={item?.file_url}
                                                        readonly={activeGroupMode === 'readonly'}
                                                        onView={() => openPhaseGallery(mediaType, item!.file_url)}
                                                        onRemove={() => handleRemovePhoto(item!)}
                                                        onFileChange={(e) => handlePhotoSelect(e, cat.key, mediaType)}
                                                        inputId={`upload-${activePhotoGroup}-${cat.key}`}
                                                    />
                                                )
                                            })}
                                        </ul>
                                    )}

                                    {activeExtraGroup && (
                                        <div className="space-y-4">
                                            <div className={`border rounded-xl p-4 sm:p-5 ${innerCard}`}>
                                                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                                                    <div>
                                                        <h3 className={`font-semibold text-sm ${isDark ? 'text-brand-300' : 'text-brand-700'}`}>{EXTRA_GROUP_LABELS[activeExtraGroup]} photos</h3>
                                                        <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>{activeExtraGroup === 'repairing' ? 'Show the work as it happens. Optional, add as many as you like.' : 'Close-ups of damage, part codes or extra angles.'}</p>
                                                    </div>
                                                    {activeGroupMode === 'edit' && (
                                                        <div className="flex gap-2">
                                                            <label
                                                                htmlFor="tech-input-additional"
                                                                className="text-[13px] bg-brand-600 hover:bg-brand-500 text-white px-4 min-h-11 rounded-lg font-semibold cursor-pointer inline-flex items-center transition-colors"
                                                            >
                                                                {uploadingKey ? 'Uploading…' : 'Take Photo'}
                                                            </label>
                                                            <input
                                                                id="tech-input-additional"
                                                                type="file"
                                                                accept="image/*"
                                                                capture="environment"
                                                                className="hidden"
                                                                onChange={handleAdditionalPhotoSelect}
                                                            />
                                                            <label
                                                                htmlFor="tech-input-additional-file"
                                                                className={`text-[13px] px-4 min-h-11 rounded-lg font-semibold cursor-pointer inline-flex items-center transition-colors ${isDark ? 'bg-zinc-700 hover:bg-zinc-600 text-white' : 'bg-zinc-200 hover:bg-zinc-300 text-zinc-700'}`}
                                                            >
                                                                {uploadingKey ? 'Uploading…' : 'Upload'}
                                                            </label>
                                                            <input
                                                                id="tech-input-additional-file"
                                                                type="file"
                                                                accept="image/*"
                                                                className="hidden"
                                                                onChange={handleAdditionalPhotoSelect}
                                                            />
                                                        </div>
                                                    )}
                                                </div>

                                                {activeExtraPhotos.length === 0 ? (
                                                    <div className={`border border-dashed rounded-lg p-4 text-center text-[13px] font-medium ${isDark ? 'bg-zinc-950/50 border-zinc-800 text-zinc-500' : 'bg-zinc-50 border-zinc-300 text-zinc-500'}`}>
                                                        {activeGroupMode === 'edit' ? 'No photos yet. Take or upload one to add it.' : 'No photos were added.'}
                                                    </div>
                                                ) : (
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                        {activeExtraPhotos.map((item) => {
                                                            const displayTitle = extraPhotoLabel(item.category)
                                                            return (
                                                                <div key={item.id} className={`border rounded-lg p-3.5 flex flex-col justify-between gap-2.5 ${isDark ? 'bg-zinc-950/80 border-zinc-800' : 'bg-white border-zinc-200'}`}>
                                                                    <div className="flex items-center justify-between gap-2">
                                                                        <p className={`text-[13px] font-semibold ${isDark ? 'text-brand-300' : 'text-brand-700'}`}>{displayTitle}</p>
                                                                    </div>
                                                                    <PhotoThumb
                                                                        url={item.file_url}
                                                                        alt={`${selectedVehicle?.plate_number ?? ''} - ${displayTitle}`}
                                                                        onClick={() => openExtraGallery(item.file_url)}
                                                                        className="h-40"
                                                                    />
                                                                    {activeGroupMode === 'edit' && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleRemovePhoto(item)}
                                                                            className={`text-xs px-2.5 py-1.5 rounded-lg font-semibold border cursor-pointer ${isDark ? 'bg-rose-950 text-rose-400 border-rose-900' : 'bg-rose-50 text-rose-600 border-rose-200'}`}
                                                                        >
                                                                            Remove
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            )
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* The one thing to do next, always within thumb reach on a phone */}
                        {nextAction && (
                            <div className="sticky bottom-0 z-30 -mx-4 mt-6 border-t border-zinc-200 bg-white px-4 pt-3 dark:bg-zinc-900 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-zinc-800 sm:-mx-6 sm:px-6">
                                {nextAngle ? (
                                    <div className="flex flex-col gap-1 sm:flex-row sm:gap-3">
                                        <label
                                            htmlFor={`upload-${activePhotoGroup}-${nextAngle.key}-cam`}
                                            className="flex min-h-[52px] flex-1 cursor-pointer items-center justify-center gap-2.5 rounded-[10px] bg-brand-600 px-4 text-[17px] font-semibold text-white hover:bg-brand-500"
                                        >
                                            <Icon name="camera" className="h-[22px] w-[22px]" />
                                            {uploadingKey ? 'Uploading…' : `Next: ${nextAngle.label.toLowerCase().replace('(vin)', '(VIN)')}`}
                                        </label>
                                        <button type="button" onClick={nextAction.run} className="min-h-11 cursor-pointer rounded-[10px] px-4 text-[15px] font-medium text-zinc-700 underline underline-offset-2 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white">
                                            {nextAction.early}
                                        </button>
                                    </div>
                                ) : (
                                    <button type="button" onClick={nextAction.run} className="min-h-[52px] w-full cursor-pointer rounded-[10px] bg-brand-600 px-4 text-[17px] font-semibold text-white hover:bg-brand-500">
                                        {nextAction.complete ? nextAction.label : nextAction.early}
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                ) : (
                    <div>
                        <SectionHeading
                            isDark={isDark}
                            title="My jobs"
                            subtitle="Vehicles waiting for photos or being repaired. Open one to carry on."
                        />

                        {loading ? (
                            <EmptyState isDark={isDark} message="Loading workshop queue..." />
                        ) : vehicles.length === 0 ? (
                            <EmptyState isDark={isDark} message="No vehicles currently assigned to the workshop queue." />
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
                                placeholder="Search plate, model, VIN…"
                            />
                            {filteredVehicles.length === 0 ? (
                                <EmptyState isDark={isDark} message="No vehicles match your search and filters." />
                            ) : (
                                <VehicleTable vehicles={filteredVehicles} onOpen={(v) => { setSelectedVehicle(v); setVehicleInUrl(v.id) }} showFinance={false} />
                            )}
                            </>
                        )}
                    </div>
                )}
            </main>
        </div>
    )
}
