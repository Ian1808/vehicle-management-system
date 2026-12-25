"use client"

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/utils/supabase/client'
import { addWatermarkToFile } from '@/utils/watermark'
import { errorMessage } from '@/lib/errors'
import { fetchActiveVehicles, fetchVehicleMedia, fetchVehicleStatus, insertVehicle, updateVehicleStatus, deleteDocumentRecord } from '@/services/vehicleService'
import { useTheme } from '@/lib/theme'
import { PHOTO_CATEGORIES } from '@/lib/photoCategories'
import { uniqueFileSuffix } from '@/lib/uploadUtils'
import { EXTRA_GROUP_LABELS, extraPhotoGroup, extraPhotoLabel, type ExtraPhotoGroup } from '@/lib/extraPhotos'
import { getPhotoStageRules, type PhotoGroupKey } from '@/lib/photoStages'
import VehicleIntakeModal, { type OcrScanPayload } from '@/components/forms/VehicleIntakeModal'
import ConfirmModal from '@/components/ui/ConfirmModal'
import PreviewModal from '@/components/ui/PreviewModal'
import PhotoThumb from '@/components/ui/PhotoThumb'
import VehicleGallery from '@/components/ui/VehicleGallery'
import ThirdPartyAssignmentPanel from '@/components/assignments/ThirdPartyAssignmentPanel'
import Toast from '@/components/ui/Toast'
import Plate from '@/components/ui/Plate'
import { StagePanel } from '@/components/ui/StageProgress'
import VehicleTable from '@/components/ui/VehicleTable'
import SectionHeading from '@/components/ui/SectionHeading'
import EmptyState from '@/components/ui/EmptyState'
import VehicleToolbar from '@/components/ui/VehicleToolbar'
import { filterVehicles } from '@/lib/vehicleSearch'
import { frontDeskCanEditRepairCost, isReleased, pendingJobs, pendingJobsMessage, vehicleSaveError, viewOnlyMessage } from '@/lib/vehicleRules'
import { fetchAssignmentsForVehicle } from '@/services/assignmentService'
import { applyVehicleFilters, DEFAULT_VEHICLE_FILTERS, ALL_STATUSES, SCRAPPED, STATUS_LABELS, type VehicleFilters } from '@/lib/vehicleFilters'
import Icon from '@/components/ui/Icon'
import BerDetailsPanel from '@/components/forms/BerDetailsPanel'
import { fetchBerDetails } from '@/services/berDetailsService'
import { canEditClaim, canEditInspection, canEditScrapPapers, inspectionWarning } from '@/lib/berDetails'
import { countIntakeDocuments, documentLabel, INSPECTION_CERTIFICATE, INTAKE_DOCUMENTS, SCRAP_DOCUMENTS, TRANSFER_FORM } from '@/lib/documentCategories'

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

const STATUS_STEPS = ALL_STATUSES.map((key) => ({ key, label: STATUS_LABELS[key] }))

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
  const additionalPhotos = mediaItems.filter(m => extraPhotoGroup(m) === 'additional')
  const repairingPhotos = mediaItems.filter(m => extraPhotoGroup(m) === 'repairing')
  const photoStage = selectedVehicle ? getPhotoStageRules(selectedVehicle.status) : null
  const showBefore = photoStage?.before !== 'hidden'
  const showAfter = photoStage?.after !== 'hidden'
  const showRepairing = photoStage?.repairing !== 'hidden'
  const showAdditional = photoStage?.additional !== 'hidden'

  // Modals & UI State
  const [showModal, setShowModal] = useState(false)
  const [uploadingCategory, setUploadingCategory] = useState<string | null>(null)
  const [toast, setToast] = useState<ToastState>(null)
  const [confirmModal, setConfirmModal] = useState<ConfirmState>(null)
  const [previewMedia, setPreviewMedia] = useState<PreviewState>(null)
  const [detailTab, setDetailTab] = useState<'overview' | 'claim' | 'documents' | 'photos' | 'workshop' | 'inspection' | 'transfer' | 'scrap'>('overview')
  // Cost edits (intake / market / repair) open a modal popup, then a confirm modal before saving.
  const [costEdit, setCostEdit] = useState<{ field: CostField; label: string; value: string } | null>(null)
  const [pendingCostSave, setPendingCostSave] = useState<{ field: CostField; label: string; amount: number } | null>(null)
  const [costSaving, setCostSaving] = useState(false)
  const [photoGroup, setPhotoGroup] = useState<PhotoGroupKey>('before')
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

      const { error: recordError } = await supabase.from('vehicle_media').insert([{
        vehicle_id: selectedVehicle.id,
        media_type: 'document',
        category: category,
        file_url: publicURLData.publicUrl,
        uploaded_by: currentUserId,
      }])
      if (recordError) throw recordError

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
    const docCount = countIntakeDocuments(mediaItems)
    setConfirmModal({
      title: 'Proceed to Workshop',
      message: `Send vehicle ${selectedVehicle.plate_number} to the workshop for its before repair photos? Documents on file: ${docCount}/${INTAKE_DOCUMENTS.length}.`,
      confirmText: 'Proceed',
      confirmVariant: 'success',
      onConfirm: async () => {
        setConfirmModal(null)
        try {
          await updateVehicleStatus(selectedVehicle.id, 'pending_before_photos')
          setSelectedVehicle({ ...selectedVehicle, status: 'pending_before_photos' })
          showToast('Vehicle status updated to Before Repair!', 'success')
          const list = await fetchActiveVehicles(userRole === 'admin' ? null : userCompanyId)
          setVehicles(list)
        } catch (err) {
          showToast(errorMessage(err, 'Failed to update status'), 'error')
        }
      }
    })
  }

  // Front desk does the final check, so unfinished third-party jobs stop the vehicle from being closed.
  async function hasPendingJobs(vehicleId: string, target = 'Road Ready'): Promise<boolean> {
    const pending = pendingJobs(await fetchAssignmentsForVehicle(vehicleId))
    if (pending.length === 0) return false
    showToast(pendingJobsMessage(pending.length, target), 'error')
    setDetailTab('workshop')
    return true
  }

  async function handleMarkRoadReady() {
    if (!selectedVehicle) return
    let warning: string | null = null
    try {
      if (await hasPendingJobs(selectedVehicle.id)) return
    } catch (err) {
      showToast(errorMessage(err, 'Could not check third-party jobs. Please try again.'), 'error')
      return
    }
    try {
      warning = inspectionWarning(await fetchBerDetails(selectedVehicle.id))
    } catch {
      // A warning only, so a failed lookup must not stop the release.
      warning = 'The inspection result could not be checked.'
    }
    setConfirmModal({
      title: 'Mark Road Ready',
      message: `${warning ? `${warning} ` : ''}Release vehicle ${selectedVehicle.plate_number} for customer hand-over? After this the vehicle can only be viewed.`,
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

  function requestMarkScrapped() {
    if (!selectedVehicle) return
    const vehicle = selectedVehicle
    setConfirmModal({
      title: 'Mark as Scrapped',
      message: `Mark vehicle ${vehicle.plate_number} as Scrapped? Its details can then only be viewed, but you can still upload its scrap papers. Only an administrator can reopen it.`,
      confirmText: 'Mark as Scrapped',
      confirmVariant: 'danger',
      onConfirm: async () => {
        setConfirmModal(null)
        try {
          if (await hasPendingJobs(vehicle.id, STATUS_LABELS[SCRAPPED])) return
          // Re-read the stage, because this page can stay open after someone else moves the vehicle.
          const current = await fetchVehicleStatus(vehicle.id)
          if (isReleased(current)) throw new Error(viewOnlyMessage(current))
          await updateVehicleStatus(vehicle.id, SCRAPPED)
          setSelectedVehicle({ ...vehicle, status: SCRAPPED })
          setDetailTab('scrap')
          showToast(`${vehicle.plate_number} marked as Scrapped. Upload its papers here.`, 'success')
          setVehicles(await fetchActiveVehicles(userRole === 'admin' ? null : userCompanyId))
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

      // Re-read the stage, because this page can stay open after someone else closes the vehicle.
      const current = await fetchVehicleStatus(selectedVehicle.id)
      if (isReleased(current)) throw new Error(viewOnlyMessage(current))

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
        title: `${selectedVehicle?.plate_number ?? ''} - ${PHOTO_CATEGORIES.find(c => c.key === m.category)?.label ?? m.category} (${phase === 'photo_before' ? 'Before Repair' : 'After Repair'})`,
      }))
    setPreviewMedia({ items, index: Math.max(0, items.findIndex(it => it.url === clickedUrl)) })
  }

  function openExtraGallery(group: ExtraPhotoGroup, clickedUrl: string) {
    const items = (group === 'repairing' ? repairingPhotos : additionalPhotos).map(item => ({
      url: item.file_url,
      title: `${selectedVehicle?.plate_number ?? ''} - ${extraPhotoLabel(item.category)} (${EXTRA_GROUP_LABELS[group]})`,
    }))
    setPreviewMedia({ items, index: Math.max(0, items.findIndex(it => it.url === clickedUrl)) })
  }

  const innerCard = isDark ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-zinc-50'

  // Manager & admin detail view: read-only by default; "Edit Details" unlocks a staged edit session.
  // Front desk: editable while the job is open, locked once the vehicle is completed / road ready.
  const restrictedRole = userRole === 'manager' || userRole === 'admin'
  const archivedStatus = selectedVehicle?.status === 'completed' || isReleased(selectedVehicle?.status)
  // Road Ready and Scrapped are view-only for every role here; only the Admin Hub can reopen it.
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
      // Closing the vehicle: apply job changes first, then stop if any are unfinished.
      if (stagedStatusChange && isReleased(stagedStatusChange) && selectedVehicle) {
        await commitAssignmentsRef.current?.()
        if (await hasPendingJobs(selectedVehicle.id, STATUS_LABELS[stagedStatusChange])) return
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

  const docCount = countIntakeDocuments(mediaItems)
  const beforePhotos = mediaItems.filter(m => m.media_type === 'photo_before')
  const afterPhotos = mediaItems.filter(m => m.media_type === 'photo_after')
  const photoCount = beforePhotos.length + repairingPhotos.length + afterPhotos.length + additionalPhotos.length
  const visiblePhotoGroups = [
    ...(showBefore ? [{ key: 'before' as const, label: 'Before Repair', count: beforePhotos.length }] : []),
    ...(showRepairing ? [{ key: 'repairing' as const, label: EXTRA_GROUP_LABELS.repairing, count: repairingPhotos.length }] : []),
    ...(showAfter ? [{ key: 'after' as const, label: 'After Repair', count: afterPhotos.length }] : []),
    ...(showAdditional ? [{ key: 'additional' as const, label: 'Additional', count: additionalPhotos.length }] : []),
  ]
  const activePhotoGroup = visiblePhotoGroups.some(g => g.key === photoGroup) ? photoGroup : (visiblePhotoGroups[0]?.key ?? 'before')
  const activeExtraGroup: ExtraPhotoGroup | null = activePhotoGroup === 'repairing' || activePhotoGroup === 'additional' ? activePhotoGroup : null
  const activeExtraPhotos = activeExtraGroup === 'repairing' ? repairingPhotos : additionalPhotos

  function renderDocumentCard(vehicle: Vehicle, cat: string, canEdit: boolean) {
    const doc = mediaItems.find(m => m.media_type === 'document' && m.category === cat)
    return (
      <div key={cat} className={`border rounded-xl p-5 flex flex-col justify-between ${innerCard}`}>
        <div>
          <p className={`text-[13px] font-semibold mb-1 ${isDark ? 'text-white' : 'text-zinc-900'}`}>{documentLabel(cat)}</p>
          <p className={`text-[13px] font-medium mb-5 ${doc ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500'}`}>{doc ? 'Verified & Stored' : 'Pending Upload'}</p>
          {editing && pendingDocOps.some(o => o.type === 'remove' && o.category === cat) && (
            <p className="-mt-4 mb-3 text-xs font-semibold text-rose-700 dark:text-rose-400">● Will be removed on save</p>
          )}
          {editing && pendingDocOps.some(o => o.type === 'upload' && o.category === cat) && (
            <p className="-mt-4 mb-3 text-xs font-semibold text-brand-700 dark:text-brand-400">● Queued — upload on save</p>
          )}
        </div>
        {doc ? (
          <div className="flex gap-2">
            <button onClick={() => setPreviewMedia({ items: [{ url: doc.file_url, title: `${vehicle.plate_number} - ${documentLabel(cat)}` }], index: 0 })} className={`${canEdit ? 'w-1/2' : 'w-full'} py-2.5 rounded-lg text-[13px] font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-brand-950 text-brand-300 hover:bg-brand-900 border-brand-800' : 'bg-brand-50 text-brand-700 hover:bg-brand-100 border-brand-200'}`}>View</button>
            {canEdit && (
              <button onClick={() => requestDeleteDocument(cat)} className={`w-1/2 py-2.5 rounded-lg text-[13px] font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 text-rose-300 hover:bg-rose-900 border-rose-900' : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border-rose-200'}`}>Remove</button>
            )}
          </div>
        ) : (
          canEdit && (
            <div>
              <label htmlFor={`file-${cat}`} className="w-full block text-center bg-brand-600 hover:bg-brand-500 text-white py-2.5 rounded-lg text-[13px] font-semibold cursor-pointer">
                {uploadingCategory === cat ? 'Uploading…' : 'Upload File'}
              </label>
              <input id={`file-${cat}`} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => handleFileSelect(e, cat)} />
            </div>
          )
        )}
      </div>
    )
  }

  return (
    <div className={`min-h-screen ${embedded ? '' : 'pb-24 lg:pb-0 '}bg-background text-foreground`}>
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
        <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className={`border rounded-xl shadow-xl max-w-sm w-full p-6 ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'}`}>
            <h3 className="text-lg font-semibold mb-1">Edit {costEdit.label}</h3>
            <p className={`text-[13px] mb-4 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>Set the {costEdit.label.toLowerCase()} for {selectedVehicle?.plate_number}.</p>
            <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>{costEdit.label} (RM)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00"
              value={costEdit.value}
              onChange={(e) => setCostEdit({ ...costEdit, value: e.target.value })}
              autoFocus
              className={`w-full border rounded-lg p-3 text-sm font-semibold ${isDark ? 'bg-zinc-950 border-zinc-700 text-white' : 'bg-zinc-50 border-zinc-300 text-zinc-900'}`}
            />
            <div className="flex justify-end gap-3 pt-5">
              <button
                type="button"
                onClick={() => setCostEdit(null)}
                className={`px-5 py-2.5 rounded-lg text-[13px] font-semibold cursor-pointer ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700'}`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={continueCostEdit}
                className="px-6 py-2.5 rounded-lg text-[13px] font-semibold bg-brand-600 hover:bg-brand-500 text-white cursor-pointer"
              >
                Continue →
              </button>
            </div>
          </div>
        </div>
      )}
      {showSaveDiscard && (
        <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className={`border rounded-xl shadow-xl max-w-sm w-full p-6 ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'}`}>
            <h3 className="text-lg font-semibold mb-1">Save Changes?</h3>
            <p className={`text-[13px] mb-5 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>Apply your staged changes to this vehicle, or discard them? Unsaved changes will be lost.</p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={handleDiscardChanges}
                className={`px-5 py-2.5 rounded-lg text-[13px] font-semibold cursor-pointer border ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
              >
                Discard Changes
              </button>
              <button
                type="button"
                onClick={handleSaveChanges}
                className="px-6 py-2.5 rounded-lg text-[13px] font-semibold bg-brand-600 hover:bg-brand-500 text-white cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
      <PreviewModal preview={previewMedia} onClose={() => setPreviewMedia(null)} onDownload={handleDownload} onNavigate={(index) => setPreviewMedia(prev => (prev ? { ...prev, index } : prev))} isDark={isDark} />

      <main className={embedded ? '' : 'max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-24 lg:pb-8'}>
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
              }} className="-ml-1 flex min-h-11 w-fit cursor-pointer items-center gap-1 text-[15px] text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white">
                <Icon name="back" /> All vehicles
              </button>
              {restrictedRole && !released && (
                <button
                  onClick={() => editMode ? (hasStagedChanges() ? setShowSaveDiscard(true) : handleSaveChanges()) : requestEnterEditMode()}
                  className={editMode
                    ? 'bg-brand-600 hover:bg-brand-500 text-white px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer'
                    : 'bg-brand-600 hover:bg-brand-500 text-white px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer'}
                >
                  {editMode ? 'Save Changes' : 'Edit Details'}
                </button>
              )}
            </div>

            <div>
              <StagePanel status={editing && stagedStatusChange ? stagedStatusChange : selectedVehicle.status}>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <h2><Plate value={selectedVehicle.plate_number} size="lg" /></h2>
                <div className="min-w-0">
                  <p className="text-lg font-semibold leading-snug">{selectedVehicle.make_model_year}</p>
                  <p className="break-all text-sm text-zinc-600 dark:text-zinc-400">VIN {selectedVehicle.chassis_number}</p>
                </div>
              </div>
              </StagePanel>

              {/* Status-driven next step */}
              <div className={`mt-5 rounded-xl border p-4 sm:p-5 ${isDark ? 'border-zinc-800 bg-zinc-900' : 'border-zinc-200 bg-white'}`}>
                <p className="mb-0.5 text-sm font-semibold">Next step</p>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-[15px] text-zinc-700 dark:text-zinc-300">
                    {selectedVehicle.status === 'intake' && `Complete the mandatory documents (${docCount}/${INTAKE_DOCUMENTS.length} on file) before sending the vehicle to the workshop.`}
                    {selectedVehicle.status === 'pending_before_photos' && `Waiting for the technician to take the before repair photos (${beforePhotos.length}/8 done).`}
                    {selectedVehicle.status === 'in_repair' && 'The vehicle is being repaired. The after repair photos come next.'}
                    {selectedVehicle.status === 'pending_after_photos' && `Waiting for the technician to take the after repair photos (${afterPhotos.length}/8 done).`}
                    {selectedVehicle.status === 'completed' && (restrictedRole
                      ? 'Repair complete — all photo evidence and documents are archived.'
                      : 'Repair complete. Enter the repair cost, fill in the Inspection tab, then press “Mark as Road Ready” to confirm the vehicle is ready.')}
                    {selectedVehicle.status === 'road_ready' && 'Vehicle is Road Ready. It can only be viewed.'}
                    {selectedVehicle.status === SCRAPPED && (restrictedRole
                      ? 'Vehicle is Scrapped. It can only be viewed.'
                      : 'Vehicle is Scrapped. Upload the JPJ form and the certificate of destruction in the Scrap tab.')}
                    {!ALL_STATUSES.some((key) => key === selectedVehicle.status) && 'Managing this vehicle.'}
                  </p>
                  {!restrictedRole && selectedVehicle.status === 'completed' && (
                    <button
                      onClick={handleMarkRoadReady}
                      className="shrink-0 bg-brand-600 hover:bg-brand-500 text-white px-4 py-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer"
                    >
                      <Icon name="flag" /> Mark as Road Ready
                    </button>
                  )}
                  {(released || (!restrictedRole && archivedStatus)) && (
                    <div className={`shrink-0 px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${isDark ? 'border-zinc-700 bg-zinc-900 text-zinc-400' : 'border-zinc-200 bg-white text-zinc-500'}`}>
                      {released ? 'View only' : 'Some details locked, manager can amend'}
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
                    }} className="shrink-0 bg-brand-600 hover:bg-brand-500 text-white px-4 py-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer">
                      <Icon name="arrowRight" /> Send to workshop
                    </button>
                  )}
                  {editing && stagedStatusChange && (
                    <p className="text-xs font-semibold text-brand-700 dark:text-brand-400">● Status change staged</p>
                  )}
                </div>
              </div>

              {/* Vehicle status override — manager/admin only, shown while editing, staged until Save */}
              {restrictedRole && !released && editing && (
                <div className={`mt-5 rounded-xl border p-4 ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200'}`}>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400"><Icon name="refresh" /> Vehicle Status Override</p>
                    {editing && stagedStatusChange && stagedStatusChange !== selectedVehicle.status && (
                      <span className="text-xs font-semibold text-brand-700 dark:text-brand-400">● Staged</span>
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
                    className={`w-full px-3.5 py-3 rounded-lg text-[13px] font-semibold border transition-colors ${editing ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'} ${isDark ? 'bg-zinc-950 border-zinc-700 text-white' : 'bg-white border-zinc-300 text-zinc-900'}`}
                  >
                    {STATUS_STEPS.map(step => (
                      <option key={step.key} value={step.key}>{step.label}</option>
                    ))}
                  </select>
                  <p className={`mt-2 text-xs font-medium ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                    {editing
                      ? 'Move this vehicle to another stage at any point. The new status is applied when you press Save Changes.'
                      : 'Read-only — press Edit Details to change this vehicle’s status.'}
                  </p>
                </div>
              )}

              {/* Detail tabs */}
              <div className="no-scrollbar mt-7 flex gap-6 overflow-x-auto border-b border-zinc-200 dark:border-zinc-700">
                {([
                  { key: 'overview' as const, label: 'Overview', count: 0 },
                  { key: 'claim' as const, label: 'Claim', count: 0 },
                  { key: 'documents' as const, label: 'Documents', count: docCount },
                  { key: 'photos' as const, label: 'Photos', count: photoCount },
                  { key: 'workshop' as const, label: 'Workshop', count: 0 },
                  { key: 'inspection' as const, label: 'Inspection', count: 0 },
                  { key: 'transfer' as const, label: 'Transfer', count: 0 },
                  ...(selectedVehicle.status === SCRAPPED ? [{ key: 'scrap' as const, label: 'Scrap', count: 0 }] : []),
                ]).map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={detailTab === tab.key}
                    onClick={() => setDetailTab(tab.key)}
                    className={`min-h-11 shrink-0 cursor-pointer whitespace-nowrap border-b-2 text-[15px] transition-colors ${detailTab === tab.key ? 'border-brand-600 font-semibold dark:border-brand-400' : 'border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'}`}
                  >
                    {tab.label}{tab.count > 0 ? ` (${tab.count})` : ''}
                  </button>
                ))}
              </div>

              {/* --- Overview tab --- */}
              {detailTab === 'overview' && (
                <div className="pt-5">
                  <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <VehicleGallery
                      key={selectedVehicle.id}
                      media={mediaItems}
                      status={selectedVehicle.status}
                      plate={selectedVehicle.plate_number}
                      onOpen={(items, index) => setPreviewMedia({ items, index })}
                    />
                  <dl className="rounded-xl border border-zinc-200 bg-white px-4 py-1 dark:border-zinc-800 dark:bg-zinc-900 sm:px-5">
                    {([
                      { field: 'intake_cost' as const, label: 'Intake cost', editLabel: 'Intake Cost', canEdit: canEditCore },
                      { field: 'market_value' as const, label: 'Market value', editLabel: 'Market Value', canEdit: canEditCore },
                      { field: 'repair_cost' as const, label: 'Repair cost', editLabel: 'Repair Cost', canEdit: restrictedRole ? editing && archivedStatus : frontDeskCanEditRepairCost(selectedVehicle.status) },
                    ]).map((cost) => (
                      <div key={cost.field} className="flex min-h-14 items-center gap-3 border-b border-zinc-200 py-2 last:border-0 dark:border-zinc-800">
                        <dt className="text-[15px] text-zinc-600 dark:text-zinc-400">{cost.label}</dt>
                        <dd className="ml-auto text-right text-lg font-semibold tabular-nums">
                          RM {Number((stagedCosts[cost.field] ?? selectedVehicle[cost.field]) || 0).toLocaleString()}
                          {editing && stagedCosts[cost.field] !== undefined && (
                            <span className="block text-[13px] font-medium text-brand-700 dark:text-brand-300">Not saved yet</span>
                          )}
                        </dd>
                        {cost.canEdit && (
                          <button
                            type="button"
                            onClick={() => openCostEdit(cost.field, cost.editLabel)}
                            aria-label={`Edit ${cost.label.toLowerCase()}`}
                            className="-mr-2 grid h-11 w-11 cursor-pointer place-items-center rounded-lg text-brand-600 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-950"
                          >
                            <Icon name="edit" className="h-[18px] w-[18px]" />
                          </button>
                        )}
                      </div>
                    ))}
                    {[
                      { label: 'Insurance panel', value: selectedVehicle.insurance_panel },
                      { label: 'Bank', value: selectedVehicle.bank_name },
                      { label: 'Chassis number (VIN)', value: selectedVehicle.chassis_number },
                      { label: 'Documents', value: `${docCount} of ${INTAKE_DOCUMENTS.length} on file` },
                    ].map((fact) => (
                      <div key={fact.label} className="flex min-h-14 items-center justify-between gap-3 border-b border-zinc-200 py-2 last:border-0 dark:border-zinc-800">
                        <dt className="text-[15px] text-zinc-600 dark:text-zinc-400">{fact.label}</dt>
                        <dd className="break-all text-right text-[15px] font-semibold">{fact.value || 'None assigned'}</dd>
                      </div>
                    ))}
                  </dl>
                  </div>
                  {!restrictedRole && !released && (
                    <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-zinc-200 pt-5 sm:flex-row sm:items-center dark:border-zinc-800">
                      <p className="text-[15px] text-zinc-600 dark:text-zinc-400">If this vehicle will not be repaired, close it as Scrapped.</p>
                      <button
                        type="button"
                        onClick={requestMarkScrapped}
                        className="min-h-11 shrink-0 cursor-pointer rounded-lg border border-rose-300 px-4 text-[15px] font-semibold text-rose-700 transition-colors hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950"
                      >
                        Mark as Scrapped
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* --- Documents tab --- */}
              {detailTab === 'documents' && (
                <div className="pt-6">
                  <h3 className={`text-sm font-semibold mb-4 ${isDark ? 'text-white' : 'text-zinc-900'}`}>Mandatory Document Management</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {INTAKE_DOCUMENTS.map((cat) => renderDocumentCard(selectedVehicle, cat, canEditCore))}
                  </div>
                </div>
              )}

              {/* --- Photos tab --- */}
              {detailTab === 'photos' && (
                <div className="pt-6">
                  <h3 className={`text-sm font-semibold mb-4 ${isDark ? 'text-white' : 'text-zinc-900'}`}>{restrictedRole && !editMode ? 'Technician Photo Evidence (Read-Only)' : 'Technician Photo Evidence'}</h3>

                  {/* Before / After / Additional separated tabs */}
                  <div className="flex gap-2 flex-wrap">
                    {visiblePhotoGroups.map(g => (
                      <button
                        key={g.key}
                        onClick={() => setPhotoGroup(g.key)}
                        className={`px-4 py-2 rounded-lg text-[13px] font-semibold border cursor-pointer transition-colors ${activePhotoGroup === g.key ? 'bg-brand-600 text-white border-brand-600' : isDark ? 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white' : 'border-zinc-200 bg-white text-zinc-600 hover:text-zinc-900'}`}
                      >
                        {g.label} · {g.count}
                      </button>
                    ))}
                  </div>

                  {activePhotoGroup === 'before' && (
                    <div className="mt-5">
                      {beforePhotos.length === 0 ? (
                        <p className={`text-[13px] font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>No before repair photos yet.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {beforePhotos.map((item) => {
                            const cat = PHOTO_CATEGORIES.find(c => c.key === item.category)
                            return (
                              <div key={item.id} className={`border rounded-xl p-4 flex flex-col justify-between ${innerCard}`}>
                                <p className={`text-[13px] font-semibold mb-3 ${isDark ? 'text-white' : 'text-zinc-900'}`}>{cat?.label ?? item.category}</p>
                                <PhotoThumb url={item.file_url} alt={`${selectedVehicle.plate_number} - ${cat?.label ?? item.category} (Before)`} onClick={() => openPhaseGallery('photo_before', item.file_url)} className="h-48" />
                                {canEditPhotos && (
                                  <button onClick={() => requestRemovePhoto(item)} className={`mt-2 w-full py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}>{pendingPhotoRemovals.some(p => p.id === item.id) ? 'Staged to Remove' : 'Remove'}</button>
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
                        <p className={`text-[13px] font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>No after repair photos yet.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {afterPhotos.map((item) => {
                            const cat = PHOTO_CATEGORIES.find(c => c.key === item.category)
                            return (
                              <div key={item.id} className={`border rounded-xl p-4 flex flex-col justify-between ${innerCard}`}>
                                <p className={`text-[13px] font-semibold mb-3 ${isDark ? 'text-white' : 'text-zinc-900'}`}>{cat?.label ?? item.category}</p>
                                <PhotoThumb url={item.file_url} alt={`${selectedVehicle.plate_number} - ${cat?.label ?? item.category} (After)`} onClick={() => openPhaseGallery('photo_after', item.file_url)} className="h-48" />
                                {canEditPhotos && (
                                  <button onClick={() => requestRemovePhoto(item)} className={`mt-2 w-full py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}>{pendingPhotoRemovals.some(p => p.id === item.id) ? 'Staged to Remove' : 'Remove'}</button>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {activeExtraGroup && (
                    <div className="mt-5">
                      {activeExtraPhotos.length === 0 ? (
                        <p className={`text-[13px] font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>No {EXTRA_GROUP_LABELS[activeExtraGroup].toLowerCase()} photos yet.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                          {activeExtraPhotos.map((item) => (
                            <div key={item.id} className={`border rounded-xl p-4 flex flex-col justify-between ${innerCard}`}>
                              <div>
                                <p className={`text-[13px] font-semibold mb-1 ${isDark ? 'text-white' : 'text-zinc-900'}`}>{extraPhotoLabel(item.category)}</p>
                                <p className="text-xs font-medium text-brand-700 dark:text-brand-400 mb-3"><Icon name="check" /> Captured</p>
                              </div>
                              <PhotoThumb url={item.file_url} alt={`${selectedVehicle.plate_number} - ${extraPhotoLabel(item.category)} (${EXTRA_GROUP_LABELS[activeExtraGroup]})`} onClick={() => openExtraGallery(activeExtraGroup, item.file_url)} className="h-40" />
                              {canEditPhotos && (
                                <button onClick={() => requestRemovePhoto(item)} className={`mt-2 w-full py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}><Icon name="trash" /> Remove</button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* --- Claim, Inspection and Transfer tabs --- */}
              <BerDetailsPanel
                key={`ber-${selectedVehicle.id}`}
                vehicleId={selectedVehicle.id}
                status={selectedVehicle.status}
                role={userRole}
                userId={currentUserId}
                section={detailTab === 'claim' || detailTab === 'inspection' || detailTab === 'transfer' ? detailTab : null}
                showToast={showToast}
                attachment={detailTab === 'inspection'
                  ? renderDocumentCard(selectedVehicle, INSPECTION_CERTIFICATE, restrictedRole ? editing : canEditInspection(userRole, selectedVehicle.status))
                  : detailTab === 'transfer'
                    ? renderDocumentCard(selectedVehicle, TRANSFER_FORM, restrictedRole ? editing : canEditClaim(userRole, selectedVehicle.status))
                    : null}
              />

              {/* --- Scrap tab --- */}
              {detailTab === 'scrap' && selectedVehicle.status === SCRAPPED && (
                <div className="pt-6">
                  <h3 className="mb-4 text-lg font-semibold">Scrap papers</h3>
                  <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
                    {SCRAP_DOCUMENTS.map((cat) => renderDocumentCard(selectedVehicle, cat, canEditScrapPapers(userRole, selectedVehicle.status)))}
                  </div>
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
            </div>
          </div>
        ) : detailOnly ? null : (
          <div>
            <SectionHeading
              isDark={isDark}
              title="Vehicles"
              right={
                <button onClick={() => setShowModal(true)} className="flex min-h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-brand-600 px-4 text-[15px] font-semibold text-white transition-colors hover:bg-brand-500">
                  <Icon name="plus" className="h-[18px] w-[18px]" /> Add vehicle
                </button>
              }
            />

            {!loading && vehicles.length > 0 && (
              <VehicleToolbar
                vehicles={vehicles}
                query={vehicleQuery}
                onQueryChange={setVehicleQuery}
                filters={vehicleFilters}
                onFiltersChange={setVehicleFilters}
                shown={filteredVehicles.length}
                total={vehicles.length}
                placeholder="Search plate, model, VIN, panel…"
              />
            )}

            {loading ? (
              <EmptyState isDark={isDark} message="Loading vehicle registry..." />
            ) : vehicles.length === 0 ? (
              <EmptyState isDark={isDark} message="No vehicles found. Press “Add vehicle” to get started." />
            ) : filteredVehicles.length === 0 ? (
              <EmptyState isDark={isDark} message="No vehicles match your search and filters." />
            ) : (
              <VehicleTable vehicles={filteredVehicles} onOpen={setSelectedVehicle} />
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
