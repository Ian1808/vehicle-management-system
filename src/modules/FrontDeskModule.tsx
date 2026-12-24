"use client"

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/utils/supabase/client'
import { addWatermarkToFile } from '@/utils/watermark'
import { errorMessage } from '@/lib/errors'
import { fetchActiveVehicles, fetchVehicleMedia, insertVehicle, updateVehicleStatus, deleteDocumentRecord } from '@/services/vehicleService'
import { useTheme } from '@/lib/theme'
import { PHOTO_CATEGORIES } from '@/lib/photoCategories'
import { uniqueFileSuffix } from '@/lib/uploadUtils'
import { getPhotoStageRules } from '@/lib/photoStages'
import VehicleIntakeModal, { type OcrScanPayload } from '@/components/forms/VehicleIntakeModal'
import ConfirmModal from '@/components/ui/ConfirmModal'
import PreviewModal from '@/components/ui/PreviewModal'
import PhotoThumb from '@/components/ui/PhotoThumb'
import ThirdPartyAssignmentPanel from '@/components/assignments/ThirdPartyAssignmentPanel'
import Toast from '@/components/ui/Toast'
import Card from '@/components/ui/Card'
import StatusBadge from '@/components/ui/StatusBadge'
import SectionHeading from '@/components/ui/SectionHeading'
import EmptyState from '@/components/ui/EmptyState'
import ResponsiveTable from '@/components/ui/ResponsiveTable'
import VehicleToolbar from '@/components/ui/VehicleToolbar'
import { filterVehicles } from '@/lib/vehicleSearch'
import { isReleased, pendingJobs, pendingJobsMessage, vehicleSaveError } from '@/lib/vehicleRules'
import { fetchAssignmentsForVehicle } from '@/services/assignmentService'
import { applyVehicleFilters, DEFAULT_VEHICLE_FILTERS, type VehicleFilters } from '@/lib/vehicleFilters'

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
  created_at: string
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
  onConfirm?: () => void
} | null
type PreviewState = { items: { url: string; title: string }[]; index: number } | null
type CostField = 'intake_cost' | 'market_value' | 'repair_cost'

const DOCUMENT_CATEGORIES = ['grant', 'jpj', 'insurance', 'ber'] as const

const STATUS_STEPS: { key: string; label: string; short: string }[] = [
  { key: 'intake', label: 'Intake', short: 'Intake' },
  { key: 'pending_before_photos', label: 'Before Photos', short: 'Before' },
  { key: 'in_repair', label: 'In Repair', short: 'Repair' },
  { key: 'pending_after_photos', label: 'After Photos', short: 'After' },
  { key: 'completed', label: 'Completed', short: 'Done' },
  { key: 'road_ready', label: 'Road Ready', short: 'Ready' },
]

function documentLabel(category: string): string {
  return category === 'grant' ? 'Vehicle Grant (VOC)' : category === 'jpj' ? 'JPJ Inspection' : category === 'insurance' ? 'Insurance' : 'BER Form'
}

function additionalLabel(category: string): string {
  return category.replace(/^extra_/, '').replace(/_[a-f0-9]{8}$/i, '').replace(/_/g, ' ')
}

export default function FrontDeskModule({ embedded = false, detailOnly = false, initialVehicleId = null, onExit }: {
  embedded?: boolean
  detailOnly?: boolean
  initialVehicleId?: string | null
  onExit?: () => void
}) {
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null)
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [vehicleQuery, setVehicleQuery] = useState('')
  const [vehicleFilters, setVehicleFilters] = useState<VehicleFilters>(DEFAULT_VEHICLE_FILTERS)
  const filteredVehicles = applyVehicleFilters(filterVehicles(vehicles, vehicleQuery), vehicleFilters)
  const additionalPhotos = mediaItems.filter(m => m.media_type === 'photo_additional')
  const photoStage = selectedVehicle ? getPhotoStageRules(selectedVehicle.status) : null
  const showBefore = photoStage?.before !== 'hidden'
  const showAfter = photoStage?.after !== 'hidden'
  const showAdditional = photoStage?.additional !== 'hidden'

  // Modals & UI State
  const [showModal, setShowModal] = useState(false)
  const [uploadingCategory, setUploadingCategory] = useState<string | null>(null)
  const [toast, setToast] = useState<ToastState>(null)
  const [confirmModal, setConfirmModal] = useState<ConfirmState>(null)
  const [previewMedia, setPreviewMedia] = useState<PreviewState>(null)
  const [detailTab, setDetailTab] = useState<'overview' | 'documents' | 'photos' | 'workshop'>('overview')
  // Cost edits (intake / market / repair) open a modal popup, then a confirm modal before saving.
  const [costEdit, setCostEdit] = useState<{ field: CostField; label: string; value: string } | null>(null)
  const [pendingCostSave, setPendingCostSave] = useState<{ field: CostField; label: string; amount: number } | null>(null)
  const [costSaving, setCostSaving] = useState(false)
  const [photoGroup, setPhotoGroup] = useState<'before' | 'after' | 'additional'>('before')
  const [editMode, setEditMode] = useState(false)
  // Manager edit session staging — nothing persists until Save is confirmed.
  const [stagedCosts, setStagedCosts] = useState<Partial<Record<CostField, number>>>({})
  const [pendingDocOps, setPendingDocOps] = useState<{ type: 'upload' | 'remove'; category: string; file?: File }[]>([])
  const [pendingPhotoRemovals, setPendingPhotoRemovals] = useState<MediaItem[]>([])
  const [stagedStatusChange, setStagedStatusChange] = useState<string | null>(null)
  const [showSaveDiscard, setShowSaveDiscard] = useState(false)
  const commitAssignmentsRef = useRef<(() => Promise<void>) | null>(null)
  const resetAssignmentsRef = useRef<(() => Promise<void>) | null>(null)
  const { isDark } = useTheme()

  // User State
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [userRole, setUserRole] = useState<string>('')
  const [userCompanyId, setUserCompanyId] = useState<string | null>(null)
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([])

  const supabase = createClient()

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
          .select('role, full_name, username, company_id')
          .eq('id', user.id)
          .single()

        if (userData && userData.role !== 'front_desk' && userData.role !== 'admin' && userData.role !== 'manager') {
          showToast('Access Denied: Front Desk / Manager / Admin only.', 'error')
          setTimeout(() => { window.location.href = '/?tab=technician' }, 1500)
          return
        }

        setUserRole(userData?.role || '')
        setUserCompanyId(userData?.company_id || null)

        if (userData?.role === 'admin') {
          const { data: companiesData, error: companiesErr } = await supabase
            .from('companies')
            .select('id, name')
            .order('name', { ascending: true })
          if (!companiesErr) setCompanies(companiesData || [])
          else console.warn('Companies table might not exist yet:', companiesErr.message)
        } else if (userData?.company_id) {
          // Staff: show their own company (read-only) in the intake form.
          const { data: myCompany } = await supabase
            .from('companies')
            .select('id, name')
            .eq('id', userData.company_id)
            .single()
          if (myCompany) setCompanies([{ id: myCompany.id, name: myCompany.name }])
        }

        const list = await fetchActiveVehicles(userData?.role === 'admin' ? null : (userData?.company_id || null))
        setVehicles(list)

        // Deep-link: open a specific vehicle directly (?tab=frontdesk&vehicle=<id>, or initialVehicleId prop)
        const params = new URLSearchParams(window.location.search)
        const vehicleParam = params.get('vehicle') || initialVehicleId
        if (vehicleParam && list) {
          const target = list.find(v => v.id === vehicleParam)
          if (target) setSelectedVehicle(target)
          // Consume the URL param so it doesn't re-open on later visits
          const url = new URL(window.location.href)
          url.searchParams.delete('vehicle')
          window.history.replaceState(null, '', url.pathname + url.search)
        }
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
        setDetailTab('overview')
        setPhotoGroup('before')
        setEditMode(false)
        try {
          const media = await fetchVehicleMedia(selectedVehicle.id)
          setMediaItems(media)
        } catch (err) {
          showToast('Failed to load media items', 'error')
        }
      }
    }
    loadMedia()
  }, [selectedVehicle?.id])

  async function handleCreateVehicle(data: {
    plate_number: string
    chassis_number: string
    make_model_year: string
    insurance_panel: string
    bank_name?: string
    intake_cost: number
    market_value: number
    grantFile?: File | null
    ocrScan?: OcrScanPayload | null
    companyId?: string | null
  }) {
    try {
      // Duplicate plate / chassis prevention (active vehicles only).
      const plate = data.plate_number.trim()
      const chassis = data.chassis_number.trim()
      const [plateRes, chassisRes] = await Promise.all([
        supabase.from('vehicles').select('id').eq('is_deleted', false).eq('plate_number', plate).limit(1),
        chassis ? supabase.from('vehicles').select('id').eq('is_deleted', false).eq('chassis_number', chassis).limit(1) : Promise.resolve({ data: null, error: null }),
      ])
      if (plateRes.data && plateRes.data.length > 0) {
        showToast(`A vehicle with plate number "${data.plate_number}" is already registered.`, 'error')
        return
      }
      if (chassisRes.data && chassisRes.data.length > 0) {
        showToast(`A vehicle with chassis number "${data.chassis_number}" is already registered.`, 'error')
        return
      }

      const newId = await insertVehicle({ ...data, created_by: currentUserId, company_id: data.companyId ?? userCompanyId })
      if (!newId) throw new Error('Vehicle record was created but its ID could not be resolved.')

      // Persist the OCR scan-score record for admin monitoring (kept per vehicle).
      if (data.ocrScan) {
        try {
          await supabase.from('vehicle_media').insert([{
            vehicle_id: newId,
            media_type: 'scan_log',
            category: 'scan',
            file_url: JSON.stringify(data.ocrScan),
          }])
        } catch (err: unknown) {
          console.warn('Could not persist OCR scan log:', err instanceof Error ? err.message : err)
        }
      }

      // Auto-store the scanned grant photo as the mandatory Vehicle Grant (VOC) document.
      if (data.grantFile) {
        try {
          const watermarkLabel = `CONFIDENTIAL • ${data.plate_number.toUpperCase()} • GRANT (VOC) • ${new Date().toLocaleDateString()}`
          const fileToUpload = await addWatermarkToFile(data.grantFile, watermarkLabel)
          const fileExt = fileToUpload.name.split('.').pop()?.toLowerCase() || 'jpg'
          const fileName = `${newId}/docs/grant_${uniqueFileSuffix()}.${fileExt}`

          const { data: uploadData, error: uploadError } = await supabase.storage
            .from('vehicle-files')
            .upload(fileName, fileToUpload, { cacheControl: '3600', upsert: true })
          if (uploadError) throw uploadError

          const { data: publicURLData } = supabase.storage.from('vehicle-files').getPublicUrl(uploadData.path)
          await supabase.from('vehicle_media').insert([{
            vehicle_id: newId,
            media_type: 'document',
            category: 'grant',
            file_url: publicURLData.publicUrl,
            uploaded_by: currentUserId,
          }])
          showToast('Vehicle registered — scanned grant auto-stored as Vehicle Grant (VOC)!', 'success')
        } catch (err: unknown) {
          showToast(`Vehicle registered, but grant upload failed: ${err instanceof Error ? err.message : 'unknown error'}`, 'error')
        }
      } else {
        showToast('Vehicle successfully registered!', 'success')
      }

      setShowModal(false)
      const list = await fetchActiveVehicles(userRole === 'admin' ? null : userCompanyId)
      setVehicles(list)
    } catch (err) {
      const msg = vehicleSaveError(errorMessage(err, 'Failed to save vehicle'))
      showToast(msg.includes('duplicate key value violates unique constraint') ? 'A vehicle with this plate or chassis number is already registered.' : msg, 'error')
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>, category: string) {
    const file = e.target.files?.[0]
    if (!file || !selectedVehicle) return

    if (file.size > 5 * 1024 * 1024) {
      showToast('File is too large. Maximum size is 5MB.', 'error')
      e.target.value = ''
      return
    }

    setConfirmModal({
      title: 'Confirm Document Upload',
      message: `Watermark and upload "${file.name}" for ${documentLabel(category)}?`,
      confirmText: 'Upload Document',
      confirmVariant: 'primary',
      onConfirm: () => editing ? stageDocUpload(category, file) : executeFileUpload(file, category),
    })
    e.target.value = ''
  }

  function stageDocUpload(category: string, file: File) {
    setPendingDocOps(ops => [...ops.filter(o => !(o.type === 'upload' && o.category === category)), { type: 'upload', category, file }])
    showToast(`${documentLabel(category)} queued — confirm Save to upload.`, 'success')
  }

  async function executeFileUpload(file: File, category: string) {
    setConfirmModal(null)
    if (!selectedVehicle) return

    setUploadingCategory(category)
    showToast(`Watermarking & uploading ${category.toUpperCase()}...`, 'success')

    try {
      const watermarkLabel = `CONFIDENTIAL • ${selectedVehicle.plate_number} • ${category.toUpperCase()} • ${new Date().toLocaleDateString()}`
      const fileToUpload = await addWatermarkToFile(file, watermarkLabel)

      const existing = mediaItems.find(m => m.media_type === 'document' && m.category === category)
      if (existing) {
        await supabase.from('vehicle_media').delete().eq('id', existing.id)
      }

      const fileExt = fileToUpload.name.split('.').pop()?.toLowerCase() || 'jpg'
      const fileName = `${selectedVehicle.id}/docs/${category}_${uniqueFileSuffix()}.${fileExt}`

      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('vehicle-files')
        .upload(fileName, fileToUpload, { cacheControl: '3600', upsert: true })

      if (uploadError) throw uploadError

      const { data: publicURLData } = supabase.storage.from('vehicle-files').getPublicUrl(uploadData.path)

      await supabase.from('vehicle_media').insert([{
        vehicle_id: selectedVehicle.id,
        media_type: 'document',
        category: category,
        file_url: publicURLData.publicUrl,
        uploaded_by: currentUserId,
      }])

      showToast('Document stored successfully!', 'success')
      const updatedMedia = await fetchVehicleMedia(selectedVehicle.id)
      setMediaItems(updatedMedia)
    } catch (err) {
      showToast(errorMessage(err, 'Upload failed'), 'error')
    } finally {
      setUploadingCategory(null)
    }
  }

  function requestDeleteDocument(category: string) {
    setConfirmModal({
      title: 'Confirm Document Removal',
      message: `Are you sure you want to remove the ${documentLabel(category)}?`,
      confirmText: 'Remove Document',
      confirmVariant: 'danger',
      onConfirm: () => editing ? stageDocRemove(category) : executeDeleteDocument(category),
    })
  }

  function stageDocRemove(category: string) {
    setPendingDocOps(ops => [...ops.filter(o => !(o.type === 'remove' && o.category === category)), { type: 'remove', category }])
    showToast(`${documentLabel(category)} removal staged — confirm Save to apply.`, 'success')
  }

  async function executeDeleteDocument(category: string) {
    setConfirmModal(null)
    if (!selectedVehicle) return

    try {
      const doc = mediaItems.find(m => m.media_type === 'document' && m.category === category)
      if (doc && doc.file_url) {
        const pathParts = doc.file_url.split('/vehicle-files/')
        if (pathParts.length > 1) {
          await supabase.storage.from('vehicle-files').remove([decodeURIComponent(pathParts[1])])
        }
      }

      await deleteDocumentRecord(selectedVehicle.id, category)
      showToast('Document removed successfully.', 'success')
      const updatedMedia = await fetchVehicleMedia(selectedVehicle.id)
      setMediaItems(updatedMedia)
    } catch (err) {
      showToast(errorMessage(err, 'Failed to remove document'), 'error')
    }
  }

  async function handleSendToWorkshop() {
    if (!selectedVehicle) return
    const docCount = mediaItems.filter(m => m.media_type === 'document').length
    setConfirmModal({
      title: 'Proceed to Workshop',
      message: `Send vehicle ${selectedVehicle.plate_number} to the workshop for 'Before' photo capture? Documents on file: ${docCount}/4.`,
      confirmText: 'Proceed',
      confirmVariant: 'success',
      onConfirm: async () => {
        setConfirmModal(null)
        try {
          await updateVehicleStatus(selectedVehicle.id, 'pending_before_photos')
          setSelectedVehicle({ ...selectedVehicle, status: 'pending_before_photos' })
          showToast('Vehicle status updated to Pending Before Photos!', 'success')
          const list = await fetchActiveVehicles(userRole === 'admin' ? null : userCompanyId)
          setVehicles(list)
        } catch (err) {
          showToast(errorMessage(err, 'Failed to update status'), 'error')
        }
      }
    })
  }

  // Front desk does the final check, so unfinished third-party jobs stop the release.
  async function hasPendingJobs(vehicleId: string): Promise<boolean> {
    const pending = pendingJobs(await fetchAssignmentsForVehicle(vehicleId))
    if (pending.length === 0) return false
    showToast(pendingJobsMessage(pending.length), 'error')
    setDetailTab('workshop')
    return true
  }

  async function handleMarkRoadReady() {
    if (!selectedVehicle) return
    try {
      if (await hasPendingJobs(selectedVehicle.id)) return
    } catch (err) {
      showToast(errorMessage(err, 'Could not check third-party jobs. Please try again.'), 'error')
      return
    }
    setConfirmModal({
      title: 'Mark Road Ready',
      message: `Release vehicle ${selectedVehicle.plate_number} for customer hand-over? After this the vehicle can only be viewed.`,
      confirmText: 'Mark Road Ready',
      confirmVariant: 'success',
      onConfirm: async () => {
        setConfirmModal(null)
        try {
          if (await hasPendingJobs(selectedVehicle.id)) return
          await updateVehicleStatus(selectedVehicle.id, 'road_ready')
          setSelectedVehicle({ ...selectedVehicle, status: 'road_ready' })
          showToast(`${selectedVehicle.plate_number} marked Road Ready — ready for hand-over.`, 'success')
          const list = await fetchActiveVehicles(userRole === 'admin' ? null : userCompanyId)
          setVehicles(list)
        } catch (err) {
          showToast(errorMessage(err, 'Failed to update status'), 'error')
        }
      }
    })
  }

  function currentCostValue(field: CostField): number {
    if (!selectedVehicle) return 0
    return field === 'intake_cost' ? Number(selectedVehicle.intake_cost || 0)
      : field === 'market_value' ? Number(selectedVehicle.market_value || 0)
      : Number(selectedVehicle.repair_cost || 0)
  }

  // Step 1: open the value-entry modal popup.
  function openCostEdit(field: CostField, label: string) {
    if (!selectedVehicle) return
    const current = editing && stagedCosts[field] !== undefined ? stagedCosts[field]! : currentCostValue(field)
    // Prefill even when the current value is 0 — an empty input would fail validation (NaN) and block the confirm flow.
    setCostEdit({ field, label, value: String(current) })
  }

  // Step 2: validate, close the popup. In a manager edit session the change is staged; otherwise confirm & save immediately.
  function continueCostEdit() {
    if (!costEdit) return
    const amount = parseFloat(costEdit.value)
    if (Number.isNaN(amount) || amount < 0) {
      showToast('Enter a valid amount.', 'error')
      return
    }
    if (editing) {
      setCostEdit(null)
      setStagedCosts(prev => ({ ...prev, [costEdit.field]: amount }))
      showToast(`${costEdit.label} change staged — confirm Save when done.`, 'success')
      return
    }
    const oldValue = currentCostValue(costEdit.field)
    setPendingCostSave({ field: costEdit.field, label: costEdit.label, amount })
    setCostEdit(null)
    setConfirmModal({
      title: `Update ${costEdit.label}`,
      message: `Change ${costEdit.label.toLowerCase()} for ${selectedVehicle?.plate_number} from RM ${oldValue.toLocaleString()} to RM ${amount.toLocaleString()}?`,
      confirmText: 'Save Change',
      confirmVariant: 'success',
    })
  }

  // Step 3: persist after the user confirms.
  async function handleConfirmCostSave() {
    if (!selectedVehicle || !pendingCostSave) return
    const { field, label, amount } = pendingCostSave
    setCostSaving(true)
    try {
      const patch: { intake_cost?: number; market_value?: number; repair_cost?: number } =
        field === 'intake_cost' ? { intake_cost: amount }
          : field === 'market_value' ? { market_value: amount }
          : { repair_cost: amount }

      const { error } = await supabase
        .from('vehicles')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', selectedVehicle.id)

      if (error) throw error

      showToast(`${label} updated!`, 'success')
      setSelectedVehicle({ ...selectedVehicle, ...patch })
      const list = await fetchActiveVehicles(userRole === 'admin' ? null : userCompanyId)
      setVehicles(list)
    } catch (err) {
      showToast(errorMessage(err, 'Failed to update cost'), 'error')
    } finally {
      setCostSaving(false)
      setPendingCostSave(null)
      setConfirmModal(null)
    }
  }

  async function handleDownload(url: string, title: string) {
    try {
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

  function requestRemovePhoto(item: MediaItem) {
    if (editing) {
      const alreadyStaged = pendingPhotoRemovals.some(p => p.id === item.id)
      if (alreadyStaged) {
        setPendingPhotoRemovals(list => list.filter(p => p.id !== item.id))
        showToast('Photo removal undone.', 'success')
      } else {
        setPendingPhotoRemovals(list => [...list, item])
        showToast('Photo removal staged — confirm Save to apply.', 'success')
      }
      return
    }
    setConfirmModal({
      title: 'Confirm Photo Removal',
      message: `Remove this photo from vehicle ${selectedVehicle?.plate_number}? This cannot be undone.`,
      confirmText: 'Remove Photo',
      confirmVariant: 'danger',
      onConfirm: () => executeRemovePhoto(item),
    })
  }

  async function executeRemovePhoto(item: MediaItem) {
    setConfirmModal(null)
    if (!selectedVehicle) return
    try {
      const pathParts = item.file_url.split('/vehicle-files/')
      if (pathParts.length > 1) {
        await supabase.storage.from('vehicle-files').remove([decodeURIComponent(pathParts[1])])
      }
      await supabase.from('vehicle_media').delete().eq('id', item.id)
      showToast('Photo removed successfully.', 'success')
      const updatedMedia = await fetchVehicleMedia(selectedVehicle.id)
      setMediaItems(updatedMedia)
    } catch (err) {
      showToast(errorMessage(err, 'Failed to remove photo'), 'error')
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
    const items = additionalPhotos.map(item => ({
      url: item.file_url,
      title: `${selectedVehicle?.plate_number ?? ''} - ${additionalLabel(item.category)} (Additional)`,
    }))
    setPreviewMedia({ items, index: Math.max(0, items.findIndex(it => it.url === clickedUrl)) })
  }

  const innerCard = isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'

  // Manager & admin detail view: read-only by default; "Edit Details" unlocks a staged edit session.
  // Front desk: editable while the job is open, locked once the vehicle is completed / road ready.
  const restrictedRole = userRole === 'manager' || userRole === 'admin'
  const archivedStatus = selectedVehicle?.status === 'completed' || selectedVehicle?.status === 'road_ready'
  // Road Ready is view-only for every role here; only the Admin Hub can reopen it.
  const released = isReleased(selectedVehicle?.status)
  const editing = restrictedRole && editMode && !released
  const canEditCore = restrictedRole ? editing : !archivedStatus
  const canEditPhotos = editing

  function clearStaged() {
    setStagedCosts({})
    setPendingDocOps([])
    setPendingPhotoRemovals([])
    setStagedStatusChange(null)
  }

  function hasStagedChanges() {
    return Object.keys(stagedCosts).length > 0 || pendingDocOps.length > 0 || pendingPhotoRemovals.length > 0 || stagedStatusChange !== null
  }

  function requestEnterEditMode() {
    setConfirmModal({
      title: 'Enter Edit Mode?',
      message: 'You can edit price, documents, photos, and third-party technicians. Changes are staged and only saved when you confirm Save.',
      confirmText: 'Start Editing',
      confirmVariant: 'success',
      onConfirm: () => { setConfirmModal(null); setEditMode(true) },
    })
  }

  async function handleSaveChanges() {
    setShowSaveDiscard(false)
    try {
      // Releasing the vehicle: apply job changes first, then stop if any are unfinished.
      if (stagedStatusChange === 'road_ready' && selectedVehicle) {
        await commitAssignmentsRef.current?.()
        if (await hasPendingJobs(selectedVehicle.id)) return
      }
      // Costs
      const costEntries = Object.entries(stagedCosts)
      if (costEntries.length > 0) {
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
        for (const [field, amount] of costEntries) patch[field] = amount
        const { error } = await supabase.from('vehicles').update(patch).eq('id', selectedVehicle!.id)
        if (error) throw error
        setSelectedVehicle(v => (v ? { ...v, ...stagedCosts } : v))
      }
      // Documents (in order: uploads then removals)
      for (const op of pendingDocOps) {
        if (op.type === 'upload' && op.file) await executeFileUpload(op.file, op.category)
      }
      for (const op of pendingDocOps) {
        if (op.type === 'remove') await executeDeleteDocument(op.category)
      }
      // Photos
      for (const item of pendingPhotoRemovals) await executeRemovePhoto(item)
      // Status change
      if (stagedStatusChange && selectedVehicle) {
        await updateVehicleStatus(selectedVehicle.id, stagedStatusChange)
        setSelectedVehicle(v => (v ? { ...v, status: stagedStatusChange } : v))
      }
      // Third-party assignments
      await commitAssignmentsRef.current?.()
      const list = await fetchActiveVehicles(userRole === 'admin' ? null : userCompanyId)
      setVehicles(list)
      clearStaged()
      setEditMode(false)
      showToast('Changes saved.', 'success')
    } catch (err) {
      showToast(errorMessage(err, 'Failed to save changes'), 'error')
    }
  }

  async function handleDiscardChanges() {
    setShowSaveDiscard(false)
    clearStaged()
    setEditMode(false)
    await resetAssignmentsRef.current?.()
    showToast('Changes discarded.', 'success')
  }

  const docCount = mediaItems.filter(m => m.media_type === 'document').length
  const beforePhotos = mediaItems.filter(m => m.media_type === 'photo_before')
  const afterPhotos = mediaItems.filter(m => m.media_type === 'photo_after')
  const photoCount = beforePhotos.length + afterPhotos.length
  const visiblePhotoGroups = [
    ...(showBefore ? [{ key: 'before' as const, label: 'Before Repair', count: beforePhotos.length }] : []),
    ...(showAfter ? [{ key: 'after' as const, label: 'After Repair', count: afterPhotos.length }] : []),
    ...(showAdditional ? [{ key: 'additional' as const, label: 'Additional', count: additionalPhotos.length }] : []),
  ]
  const activePhotoGroup = visiblePhotoGroups.some(g => g.key === photoGroup) ? photoGroup : (visiblePhotoGroups[0]?.key ?? 'before')

  return (
    <div className={`min-h-screen ${embedded ? '' : 'pb-24 lg:pb-0 '}${isDark ? 'bg-slate-900 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      {toast && <Toast message={toast.message} type={toast.type} isDark={isDark} />}
      {confirmModal && (
        <ConfirmModal
          title={confirmModal.title}
          message={confirmModal.message}
          confirmText={confirmModal.confirmText}
          confirmVariant={confirmModal.confirmVariant}
          onConfirm={confirmModal.onConfirm ?? (() => handleConfirmCostSave())}
          onCancel={() => { setConfirmModal(null); setPendingCostSave(null) }}
          isDark={isDark}
        />
      )}
      {costEdit && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className={`border rounded-3xl shadow-2xl max-w-sm w-full p-6 ${isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`}>
            <h3 className="text-lg font-extrabold mb-1">✏️ Edit {costEdit.label}</h3>
            <p className={`text-xs mb-4 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Set the {costEdit.label.toLowerCase()} for {selectedVehicle?.plate_number}.</p>
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{costEdit.label} (RM)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={costEdit.value}
              onChange={(e) => setCostEdit({ ...costEdit, value: e.target.value })}
              autoFocus
              className={`w-full border rounded-xl p-3 text-sm font-bold ${isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'}`}
            />
            <div className="flex justify-end gap-3 pt-5">
              <button
                type="button"
                onClick={() => setCostEdit(null)}
                className={`px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={continueCostEdit}
                className="px-6 py-2.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer shadow-lg shadow-blue-500/20"
              >
                Continue →
              </button>
            </div>
          </div>
        </div>
      )}
      {showSaveDiscard && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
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

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-24 lg:pb-8">
        {selectedVehicle ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <button onClick={() => {
                if (editMode && hasStagedChanges()) { setShowSaveDiscard(true); return }
                if (detailOnly) { onExit?.(); return }
                setSelectedVehicle(null)
                const url = new URL(window.location.href)
                url.searchParams.delete('vehicle')
                window.history.replaceState(null, '', url.pathname + url.search)
              }} className={`text-xs font-bold px-3.5 py-2 rounded-xl border cursor-pointer ${isDark ? 'border-slate-800 bg-slate-950 text-blue-400' : 'border-slate-200 bg-white text-blue-600'}`}>
                {detailOnly ? '← Back to Fleet' : '← Back to Registry'}
              </button>
              {restrictedRole && !released && (
                <button
                  onClick={() => editMode ? (hasStagedChanges() ? setShowSaveDiscard(true) : handleSaveChanges()) : requestEnterEditMode()}
                  className={editMode
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-lg transition-all cursor-pointer'
                    : 'bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-lg transition-all cursor-pointer'}
                >
                  {editMode ? '💾 Save Changes' : '✏️ Edit Details'}
                </button>
              )}
            </div>

            <Card isDark={isDark} className="p-5 sm:p-8 mb-8 shadow-2xl">
              {/* Vehicle header */}
              <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-5 sm:gap-6 pb-6 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className={`text-2xl sm:text-3xl font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>{selectedVehicle.plate_number}</h2>
                    <StatusBadge status={editing && stagedStatusChange ? stagedStatusChange : selectedVehicle.status} />
                    {editing && stagedStatusChange && stagedStatusChange !== selectedVehicle.status && (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider text-purple-400 border border-purple-500/40">● Staged</span>
                    )}
                  </div>
                  <p className={`mt-1.5 font-semibold text-sm ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{selectedVehicle.make_model_year}</p>
                  <p className={`text-sm font-mono mt-3 inline-block max-w-full px-3.5 py-1.5 rounded-xl border break-all ${isDark ? 'bg-slate-900 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'}`}>
                    VIN: <span className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>{selectedVehicle.chassis_number}</span>
                  </p>
                </div>
                <div className={`px-5 py-4 rounded-2xl border w-full sm:w-auto ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <p className="text-[10px] uppercase text-slate-400 font-extrabold tracking-wider">Insurance Panel</p>
                  <p className={`text-base font-black mt-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>{selectedVehicle.insurance_panel || 'None Assigned'}</p>
                  <p className="mt-3 text-[10px] uppercase text-slate-400 font-extrabold tracking-wider">Bank</p>
                  <p className={`text-base font-black mt-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>{selectedVehicle.bank_name || 'None Assigned'}</p>
                </div>
              </div>

              {/* Vehicle status override — manager/admin only, staged until Save */}
              {restrictedRole && !released && (
                <div className={`mt-5 rounded-2xl border p-4 ${isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-[10px] uppercase font-extrabold tracking-wider text-slate-400">🔄 Vehicle Status Override</p>
                    {editing && stagedStatusChange && stagedStatusChange !== selectedVehicle.status && (
                      <span className="text-[9px] font-extrabold uppercase tracking-wider text-purple-400">● Staged</span>
                    )}
                  </div>
                  <select
                    aria-label="Vehicle Status Override"
                    value={editing && stagedStatusChange ? stagedStatusChange : selectedVehicle.status}
                    disabled={!editing}
                    onChange={(e) => {
                      const next = e.target.value
                      if (next === selectedVehicle.status) {
                        setStagedStatusChange(null)
                        showToast('Status change cleared.', 'success')
                      } else {
                        setStagedStatusChange(next)
                        showToast('Status change staged — confirm Save to apply.', 'success')
                      }
                    }}
                    className={`w-full px-3.5 py-3 rounded-xl text-xs font-extrabold border transition-colors ${editing ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'} ${isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'}`}
                  >
                    {STATUS_STEPS.map(step => (
                      <option key={step.key} value={step.key}>{step.label}</option>
                    ))}
                  </select>
                  <p className={`mt-2 text-[10px] font-semibold ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
                    {editing
                      ? 'Move this vehicle to another stage at any point. The new status is applied when you press Save Changes.'
                      : 'Read-only — press ✏️ Edit Details to change this vehicle’s status.'}
                  </p>
                </div>
              )}

              {/* Detail tabs — 2×2 grid on phones so all options are always visible, single row on desktop */}
              <div className="grid grid-cols-2 gap-1.5 sm:flex sm:gap-2 pt-5 pb-1 -mb-px">
                {([
                  { key: 'overview' as const, label: 'Overview', badge: 0 },
                  { key: 'documents' as const, label: 'Documents', badge: docCount },
                  { key: 'photos' as const, label: 'Photos', badge: photoCount },
                  { key: 'workshop' as const, label: 'Workshop', badge: 0 },
                ]).map(tab => (
                  <button
                    key={tab.key}
                    onClick={() => setDetailTab(tab.key)}
                    className={`flex items-center justify-center gap-1 px-2 sm:flex-1 sm:px-3 py-2.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${detailTab === tab.key ? 'bg-blue-600 text-white border-blue-600' : isDark ? 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white' : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'}`}
                  >
                    <span>{tab.label}</span>
                    {tab.badge > 0 && (
                      <span className={`shrink-0 px-1.5 py-0.5 rounded-full text-[9px] font-black ${detailTab === tab.key ? 'bg-white/20 text-white' : isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-500'}`}>{tab.badge}</span>
                    )}
                  </button>
                ))}
              </div>

              {/* --- Overview tab --- */}
              {detailTab === 'overview' && (
                <div className="pt-6">
                  {/* Progress stepper — wraps into an airy chip grid on mobile, connector line on desktop */}
                  <div className="flex flex-wrap gap-1.5 sm:flex-nowrap sm:items-center sm:gap-0 sm:overflow-x-auto pt-1 pb-3">
                    {STATUS_STEPS.map((step, i) => {
                      const currentIdx = STATUS_STEPS.findIndex(s => s.key === selectedVehicle.status)
                      const done = currentIdx > i
                      const current = currentIdx === i
                      return (
                        <div key={step.key} className="flex items-center sm:flex-1 sm:last:flex-none sm:min-w-0">
                          {i > 0 && <div className={`hidden sm:block h-1 flex-1 min-w-1 sm:min-w-3 mx-1 sm:mx-1.5 rounded-full ${done || current ? (isDark ? 'bg-emerald-500' : 'bg-emerald-400') : (isDark ? 'bg-slate-700' : 'bg-slate-300')}`} />}
                          <span className={`shrink-0 px-2.5 sm:px-3.5 py-1.5 rounded-full text-[10px] sm:text-[11px] font-extrabold whitespace-nowrap ${done ? (isDark ? 'bg-emerald-900/60 text-emerald-300' : 'bg-emerald-100 text-emerald-700') : current ? 'bg-blue-600 text-white' : isDark ? 'bg-slate-800 text-slate-500' : 'bg-slate-100 text-slate-400'}`}>
                            {done ? '✓ ' : ''}<span className="hidden sm:inline">{step.label}</span><span className="sm:hidden">{step.short}</span>
                          </span>
                        </div>
                      )
                    })}
                  </div>

                  {/* Status-driven next step */}
                  <div className={`mt-5 rounded-2xl border p-4 sm:p-5 ${isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-slate-50'}`}>
                    <p className="text-[10px] uppercase font-extrabold tracking-wider text-slate-400 mb-1">Next Step</p>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        {selectedVehicle.status === 'intake' && `Complete the mandatory documents (${docCount}/4 on file) before sending the vehicle to the workshop.`}
                        {selectedVehicle.status === 'pending_before_photos' && `Waiting for the technician to capture the Before photos (${beforePhotos.length}/8 done).`}
                        {selectedVehicle.status === 'in_repair' && 'Vehicle is in repair — After photos are next in the workflow.'}
                        {selectedVehicle.status === 'pending_after_photos' && `Waiting for the technician to capture the After photos (${afterPhotos.length}/8 done).`}
                        {selectedVehicle.status === 'completed' && (restrictedRole
                          ? 'Repair complete — all photo evidence and documents are archived.'
                          : 'Repair complete — all photo evidence and documents are archived. Press “Mark Road Ready” to confirm vehicle is ready.')}
                        {selectedVehicle.status === 'road_ready' && 'Vehicle is Road Ready. It can only be viewed.'}
                        {!['intake', 'pending_before_photos', 'in_repair', 'pending_after_photos', 'completed', 'road_ready'].includes(selectedVehicle.status) && 'Managing this vehicle.'}
                      </p>
                      {!restrictedRole && selectedVehicle.status === 'completed' && (
                        <button
                          onClick={handleMarkRoadReady}
                          className="shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-lg transition-all cursor-pointer"
                        >
                          🏁 Mark as Road Ready
                        </button>
                      )}
                      {(released || (!restrictedRole && archivedStatus)) && (
                        <div className={`shrink-0 px-3 py-2 rounded-xl border text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'border-slate-700 bg-slate-900 text-slate-400' : 'border-slate-200 bg-white text-slate-500'}`}>
                          {released ? '🔒 View only' : '🔒 Details locked — manager can amend'}
                        </div>
                      )}
                      {selectedVehicle.status === 'intake' && canEditCore && (
                        <button onClick={() => {
                          if (editing) {
                            setStagedStatusChange('pending_before_photos')
                            showToast('Status change staged — confirm Save to apply.', 'success')
                          } else {
                            handleSendToWorkshop()
                          }
                        }} className="shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-lg transition-all cursor-pointer">
                          ➡️ Proceed to Pending Before Photos
                        </button>
                      )}
                      {editing && stagedStatusChange && (
                        <p className="text-[9px] font-bold uppercase tracking-wider text-purple-400">● Status change staged</p>
                      )}
                    </div>
                  </div>

                  {/* Costs — stack on mobile, 3-across on desktop */}
                  <div className={`grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-5 mt-6`}>
                    <div className={`p-4 sm:p-5 rounded-2xl border ${innerCard}`}>
                      <p className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wide"><span className="hidden sm:inline">Intake Cost</span><span className="sm:hidden">Intake Cost</span></p>
                      <p className={`text-xl sm:text-2xl font-black mt-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>RM {(stagedCosts.intake_cost ?? selectedVehicle.intake_cost)?.toLocaleString()}</p>
                      {editing && stagedCosts.intake_cost !== undefined && (
                        <p className="mt-1 text-[9px] font-bold uppercase tracking-wider text-purple-400">● Staged</p>
                      )}
                      {canEditCore && (
                        <button
                          type="button"
                          onClick={() => openCostEdit('intake_cost', 'Intake Cost')}
                          className="mt-3 w-full bg-blue-600 hover:bg-blue-500 text-white px-2 py-2 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer"
                        >
                          ✏️ Edit
                        </button>
                      )}
                    </div>
                    <div className={`p-4 sm:p-5 rounded-2xl border ${innerCard}`}>
                      <p className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wide"><span className="hidden sm:inline">Market Value</span><span className="sm:hidden">Market Value</span></p>
                      <p className={`text-xl sm:text-2xl font-black mt-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>RM {(stagedCosts.market_value ?? selectedVehicle.market_value)?.toLocaleString()}</p>
                      {editing && stagedCosts.market_value !== undefined && (
                        <p className="mt-1 text-[9px] font-bold uppercase tracking-wider text-purple-400">● Staged</p>
                      )}
                      {canEditCore && (
                        <button
                          type="button"
                          onClick={() => openCostEdit('market_value', 'Market Value')}
                          className="mt-3 w-full bg-blue-600 hover:bg-blue-500 text-white px-2 py-2 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer"
                        >
                          ✏️ Edit
                        </button>
                      )}
                    </div>
                    <div className={`p-4 sm:p-5 rounded-2xl border ${innerCard}`}>
                      <p className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wide"><span className="hidden sm:inline">Total Repair Cost</span><span className="sm:hidden">Repair Cost</span></p>
                      <p className={`text-xl sm:text-2xl font-black mt-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>RM {(stagedCosts.repair_cost ?? selectedVehicle.repair_cost)?.toLocaleString()}</p>
                      {editing && stagedCosts.repair_cost !== undefined && (
                        <p className="mt-1 text-[9px] font-bold uppercase tracking-wider text-purple-400">● Staged</p>
                      )}
                      {canEditCore && (selectedVehicle.status === 'completed' || selectedVehicle.status === 'road_ready') && (
                        <button
                          type="button"
                          onClick={() => openCostEdit('repair_cost', 'Repair Cost')}
                          className="mt-3 w-full bg-blue-600 hover:bg-blue-500 text-white px-2 py-2 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer"
                        >
                          ✏️ Edit
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* --- Documents tab --- */}
              {detailTab === 'documents' && (
                <div className="pt-6">
                  <h3 className={`text-sm font-extrabold mb-4 tracking-wider uppercase ${isDark ? 'text-white' : 'text-slate-900'}`}>Mandatory Document Management</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {DOCUMENT_CATEGORIES.map((cat) => {
                      const doc = mediaItems.find(m => m.media_type === 'document' && m.category === cat)
                      return (
                        <div key={cat} className={`border rounded-2xl p-5 flex flex-col justify-between ${innerCard}`}>
                          <div>
                            <p className={`text-xs font-extrabold uppercase mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>{documentLabel(cat)}</p>
                            <p className={`text-xs font-semibold mb-5 ${doc ? 'text-emerald-400' : 'text-slate-500'}`}>{doc ? '✓ Verified & Stored' : 'Pending Upload'}</p>
                            {editing && pendingDocOps.some(o => o.type === 'remove' && o.category === cat) && (
                              <p className="-mt-4 mb-3 text-[9px] font-bold uppercase tracking-wider text-rose-400">● Will be removed on save</p>
                            )}
                            {editing && pendingDocOps.some(o => o.type === 'upload' && o.category === cat) && (
                              <p className="-mt-4 mb-3 text-[9px] font-bold uppercase tracking-wider text-purple-400">● Queued — upload on save</p>
                            )}
                          </div>
                          {doc ? (
                            <div className="flex gap-2">
                              <button onClick={() => setPreviewMedia({ items: [{ url: doc.file_url, title: `${selectedVehicle.plate_number} - ${documentLabel(cat)}` }], index: 0 })} className={`${canEditCore ? 'w-1/2' : 'w-full'} py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-blue-950 text-blue-300 hover:bg-blue-900 border-blue-800' : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border-blue-200'}`}>View</button>
                              {canEditCore && (
                                <button onClick={() => requestDeleteDocument(cat)} className={`w-1/2 py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 text-rose-300 hover:bg-rose-900 border-rose-900' : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border-rose-200'}`}>Remove</button>
                              )}
                            </div>
                          ) : (
                            canEditCore && (
                              <div>
                                <label htmlFor={`file-${cat}`} className="w-full block text-center bg-blue-600 hover:bg-blue-500 text-white py-2.5 rounded-xl text-xs font-bold cursor-pointer shadow-md">
                                  {uploadingCategory === cat ? 'Uploading…' : 'Upload File'}
                                </label>
                                <input id={`file-${cat}`} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => handleFileSelect(e, cat)} />
                              </div>
                            )
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* --- Photos tab --- */}
              {detailTab === 'photos' && (
                <div className="pt-6">
                  <h3 className={`text-sm font-extrabold tracking-wider uppercase mb-4 ${isDark ? 'text-white' : 'text-slate-900'}`}>{restrictedRole && !editMode ? 'Technician Photo Evidence (Read-Only)' : 'Technician Photo Evidence'}</h3>

                  {/* Before / After / Additional separated tabs */}
                  <div className="flex gap-2 flex-wrap">
                    {visiblePhotoGroups.map(g => (
                      <button
                        key={g.key}
                        onClick={() => setPhotoGroup(g.key)}
                        className={`px-4 py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${activePhotoGroup === g.key ? 'bg-blue-600 text-white border-blue-600 shadow-md' : isDark ? 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white' : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'}`}
                      >
                        {g.label} · {g.count}
                      </button>
                    ))}
                  </div>

                  {activePhotoGroup === 'before' && (
                    <div className="mt-5">
                      {beforePhotos.length === 0 ? (
                        <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>No Before photos captured yet.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {beforePhotos.map((item) => {
                            const cat = PHOTO_CATEGORIES.find(c => c.key === item.category)
                            return (
                              <div key={item.id} className={`border rounded-2xl p-4 flex flex-col justify-between ${innerCard}`}>
                                <p className={`text-xs font-extrabold uppercase mb-3 ${isDark ? 'text-white' : 'text-slate-900'}`}>{cat?.label ?? item.category}</p>
                                <PhotoThumb url={item.file_url} alt={`${selectedVehicle.plate_number} - ${cat?.label ?? item.category} (Before)`} onClick={() => openPhaseGallery('photo_before', item.file_url)} className="h-32 sm:h-40" />
                                {canEditPhotos && (
                                  <button onClick={() => requestRemovePhoto(item)} className={`mt-2 w-full py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}>{pendingPhotoRemovals.some(p => p.id === item.id) ? '✓ Staged to Remove' : '🗑️ Remove'}</button>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {activePhotoGroup === 'after' && (
                    <div className="mt-5">
                      {afterPhotos.length === 0 ? (
                        <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>No After photos captured yet.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {afterPhotos.map((item) => {
                            const cat = PHOTO_CATEGORIES.find(c => c.key === item.category)
                            return (
                              <div key={item.id} className={`border rounded-2xl p-4 flex flex-col justify-between ${innerCard}`}>
                                <p className={`text-xs font-extrabold uppercase mb-3 ${isDark ? 'text-white' : 'text-slate-900'}`}>{cat?.label ?? item.category}</p>
                                <PhotoThumb url={item.file_url} alt={`${selectedVehicle.plate_number} - ${cat?.label ?? item.category} (After)`} onClick={() => openPhaseGallery('photo_after', item.file_url)} className="h-32 sm:h-40" />
                                {canEditPhotos && (
                                  <button onClick={() => requestRemovePhoto(item)} className={`mt-2 w-full py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}>{pendingPhotoRemovals.some(p => p.id === item.id) ? '✓ Staged to Remove' : '🗑️ Remove'}</button>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {activePhotoGroup === 'additional' && (
                    <div className="mt-5">
                      {additionalPhotos.length === 0 ? (
                        <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>No additional photos uploaded by technician.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                          {additionalPhotos.map((item) => (
                            <div key={item.id} className={`border rounded-2xl p-4 flex flex-col justify-between ${innerCard}`}>
                              <div>
                                <p className={`text-xs font-extrabold uppercase mb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>{additionalLabel(item.category)}</p>
                                <p className="text-[11px] font-semibold text-purple-400 mb-3">✓ Captured</p>
                              </div>
                              <PhotoThumb url={item.file_url} alt={`${selectedVehicle.plate_number} - ${additionalLabel(item.category)} (Additional)`} onClick={() => openAdditionalGallery(item.file_url)} className="h-40" />
                              {canEditPhotos && (
                                <button onClick={() => requestRemovePhoto(item)} className={`mt-2 w-full py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}>🗑️ Remove</button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* --- Workshop tab (kept mounted so staged assignment ops survive tab switches) --- */}
              <div className={`pt-6 ${detailTab === 'workshop' ? '' : 'hidden'}`}>
                <ThirdPartyAssignmentPanel
                  isDark={isDark}
                  vehicleId={selectedVehicle.id}
                  vehiclePlate={selectedVehicle.plate_number}
                  companyId={userCompanyId}
                  isAdmin={userRole === 'admin'}
                  readOnly={released || (restrictedRole && !editMode)}
                  released={released}
                  finalCheck={!restrictedRole && selectedVehicle.status === 'completed'}
                  staged={editing}
                  onCommitReady={(fn) => { commitAssignmentsRef.current = fn }}
                  onResetReady={(fn) => { resetAssignmentsRef.current = fn }}
                  showToast={showToast}
                />
              </div>
            </Card>
          </div>
        ) : detailOnly ? null : (
          <div>
            <SectionHeading
              isDark={isDark}
              title="Active Vehicle Registry"
              right={
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => setShowModal(true)} className="h-8 px-3 sm:h-9 sm:px-4 whitespace-nowrap bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-[11px] sm:text-xs shadow-lg cursor-pointer transition-colors">
                    + Add Vehicle
                  </button>
                  <span className={`whitespace-nowrap text-[11px] sm:text-xs font-bold px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full border ${isDark ? 'border-slate-700 bg-slate-800 text-slate-300' : 'border-slate-200 bg-white text-slate-600'}`}>
                    Total: {vehicles.length} Vehicles
                  </span>
                </div>
              }
            />

            {!loading && vehicles.length > 0 && (
              <VehicleToolbar
                isDark={isDark}
                vehicles={vehicles}
                query={vehicleQuery}
                onQueryChange={setVehicleQuery}
                filters={vehicleFilters}
                onFiltersChange={setVehicleFilters}
                shown={filteredVehicles.length}
                total={vehicles.length}
                accent="blue"
                placeholder="Search plate, model, VIN, panel…"
              />
            )}

            {loading ? (
              <EmptyState isDark={isDark} message="Loading vehicle registry..." />
            ) : vehicles.length === 0 ? (
              <EmptyState isDark={isDark} message="No vehicles found. Click “+ Add Vehicle” to get started." />
            ) : filteredVehicles.length === 0 ? (
              <EmptyState isDark={isDark} message="No vehicles match your search and filters." />
            ) : (
              <>
                <div className="hidden md:block">
                  <ResponsiveTable isDark={isDark} minWidth="min-w-[760px]">
                <thead>
                  <tr className={`text-[11px] uppercase font-bold border-b ${isDark ? 'text-slate-400 border-slate-800 bg-slate-900/80' : 'text-slate-500 border-slate-200 bg-slate-100'}`}>
                    <th className="p-4">Plate Number</th>
                    <th className="p-4">Make / Model / Year</th>
                    <th className="p-4">Insurance Panel</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Intake Cost</th>
                    <th className="p-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className={`divide-y text-xs font-medium ${isDark ? 'divide-slate-800 text-slate-300' : 'divide-slate-200 text-slate-700'}`}>
                  {filteredVehicles.map((v) => (
                    <tr key={v.id} onClick={() => setSelectedVehicle(v)} className={`transition-colors cursor-pointer ${isDark ? 'hover:bg-slate-900/50' : 'hover:bg-slate-50'}`}>
                      <td className="p-5 font-bold text-base text-blue-400">{v.plate_number}</td>
                      <td className="p-5">{v.make_model_year}</td>
                      <td className="p-5 text-slate-400">{v.insurance_panel || 'N/A'}</td>
                      <td className="p-5">
                        <StatusBadge status={v.status} />
                      </td>
                      <td className={`p-5 font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>RM {v.intake_cost?.toLocaleString()}</td>
                      <td className="p-5 text-right">
                        <span className={`inline-block px-3.5 py-1.5 rounded-xl font-bold border ${isDark ? 'bg-blue-950 text-blue-300 border-blue-800' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>Inspect Details &rarr;</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </ResponsiveTable>
                </div>

                {/* Mobile card list — tap the card to open the vehicle */}
                <div className="md:hidden space-y-3">
                  {filteredVehicles.map((v) => (
                    <div key={v.id} onClick={() => setSelectedVehicle(v)} className={`border rounded-2xl p-5 flex flex-col gap-3 cursor-pointer active:scale-[0.99] transition-transform ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-bold text-blue-400">{v.plate_number}</span>
                        <StatusBadge status={v.status} />
                      </div>
                      <div className={`text-sm space-y-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <p className="font-semibold">{v.make_model_year}</p>
                        <p>Insurance: {v.insurance_panel || 'N/A'}</p>
                        <div className="flex items-center justify-between pt-1">
                          <p className={`font-black text-base ${isDark ? 'text-white' : 'text-slate-900'}`}>RM {v.intake_cost?.toLocaleString()}</p>
                          <span className={`text-sm font-extrabold ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>View Details ›</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </main>

      <VehicleIntakeModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSubmit={handleCreateVehicle}
        isDark={isDark}
        showToast={showToast}
        userRole={userRole}
        companies={companies}
        fixedCompanyId={userRole === 'admin' ? null : userCompanyId}
      />
    </div>
  )
}
