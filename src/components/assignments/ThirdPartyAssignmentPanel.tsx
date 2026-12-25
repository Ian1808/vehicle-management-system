"use client"

import { useEffect, useState, useMemo, useRef } from 'react'
import { createClient } from '@/utils/supabase/client'
import { fileSrc } from '@/lib/fileAccess'
import ConfirmModal from '@/components/ui/ConfirmModal'
import {
    fetchThirdPartyTechnicians,
    fetchAssignmentsForVehicle,
    createAssignment,
    completeAssignment,
    deleteAssignment,
    type VehicleAssignment,
} from '@/services/assignmentService'
import { fetchVehicleMedia } from '@/services/vehicleService'
import Icon from '@/components/ui/Icon'

// Photos uploaded by a third-party technician are stored as photo_additional with a
// category that carries the assignment id, so evidence can be grouped per assignment:
//   extra_3p_<specialty slug>_<first 8 of assignment id>
export const thirdPartyPhotoToken = (assignmentId: string) => assignmentId.slice(0, 8)

type ThirdPartyTech = {
    id: string
    full_name: string | null
    username: string
    specialty: string | null
}

type Props = {
    isDark: boolean
    vehicleId: string
    vehiclePlate: string
    companyId?: string | null
    isAdmin?: boolean
    readOnly?: boolean
    /** Vehicle is Road Ready or Scrapped: nothing here can change. */
    released?: boolean
    /** Completed vehicle at front desk: only unfinished jobs can be settled. */
    finalCheck?: boolean
    staged?: boolean
    onCommitReady?: (fn: (() => Promise<void>) | null) => void
    onResetReady?: (fn: (() => Promise<void>) | null) => void
    showToast: (msg: string, type: 'success' | 'error') => void
}

/** Shape this panel needs from vehicle_media rows (evidence grouped per assignment). */
type MediaRow = {
    id: string
    media_type: string
    category: string | null
    file_url: string
}

type PendingOp =
    | { type: 'assign'; technicianId: string; specialty: string | null; fullName: string }
    | { type: 'unassign'; assignmentId: string }
    | { type: 'complete'; assignmentId: string }

export default function ThirdPartyAssignmentPanel({ isDark, vehicleId, vehiclePlate, companyId, isAdmin = false, readOnly = false, released = false, finalCheck = false, staged = false, onCommitReady, onResetReady, showToast }: Props) {
    const [assignments, setAssignments] = useState<VehicleAssignment[]>([])
    const [techs, setTechs] = useState<ThirdPartyTech[]>([])
    const [selectedTechId, setSelectedTechId] = useState('')
    const [loading, setLoading] = useState(true)
    const [media, setMedia] = useState<MediaRow[]>([])
    const [previewUrl, setPreviewUrl] = useState<string | null>(null)
    const [removeTarget, setRemoveTarget] = useState<VehicleAssignment | null>(null)
    const [pendingOps, setPendingOps] = useState<PendingOp[]>([])
    const pendingOpsRef = useRef<PendingOp[]>([])
    useEffect(() => { pendingOpsRef.current = pendingOps }, [pendingOps])

    const supabase = useMemo(() => createClient(), [])

    useEffect(() => {
        async function load() {
            if (!vehicleId) return
            try {
                const [assignData, techData, mediaData] = await Promise.all([
                    fetchAssignmentsForVehicle(vehicleId),
                    fetchThirdPartyTechnicians(companyId, isAdmin),
                    fetchVehicleMedia(vehicleId),
                ])
                setAssignments(assignData)
                setTechs(techData)
                setMedia(
                    (mediaData as MediaRow[]).map(m => ({
                        id: m.id,
                        media_type: m.media_type,
                        category: m.category,
                        file_url: m.file_url,
                    }))
                )
                setSelectedTechId('')
            } catch (err) {
                showToast(err instanceof Error ? err.message : 'Failed to load assignments', 'error')
            } finally {
                setLoading(false)
            }
        }
        load()
    }, [vehicleId, companyId, isAdmin])

    const assignedTechIds = new Set(assignments.map(a => a.technician_id))
    const availableTechs = techs.filter(t => !assignedTechIds.has(t.id))
    const photosFor = (assignmentId: string) => media.filter(m => {
        const cat = m.category || ''
        return m.media_type === 'photo_additional' && cat.startsWith('extra_3p_') && cat.includes(thirdPartyPhotoToken(assignmentId))
    })

    async function handleAssign() {
        if (!selectedTechId) {
            showToast('Please select a third-party technician first.', 'error')
            return
        }
        const tech = techs.find(t => t.id === selectedTechId)
        if (staged) {
            setPendingOps(ops => [...ops, { type: 'assign', technicianId: selectedTechId, specialty: tech?.specialty || null, fullName: tech?.full_name || 'Technician' }])
            setAssignments(as => [...as, {
                id: `tmp-${Date.now()}`,
                vehicle_id: vehicleId,
                technician_id: selectedTechId,
                specialty: tech?.specialty || null,
                status: 'assigned',
                created_at: new Date().toISOString(),
                completed_at: null,
                users: { full_name: tech?.full_name || 'Technician', specialty: tech?.specialty || null, technician_type: 'third_party' },
            }])
            setSelectedTechId('')
            showToast('Assignment staged — confirm Save to apply.', 'success')
            return
        }
        try {
            await createAssignment(vehicleId, selectedTechId, tech?.specialty || null)
            showToast(`${tech?.full_name || 'Technician'} assigned to ${vehiclePlate}.`, 'success')
            const assignData = await fetchAssignmentsForVehicle(vehicleId)
            setAssignments(assignData)
            setSelectedTechId('')
        } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to assign technician', 'error')
        }
    }

    async function handleUnassign(assignment: VehicleAssignment) {
        if (staged) {
            setPendingOps(ops => [...ops, { type: 'unassign', assignmentId: assignment.id }])
            setAssignments(as => as.filter(a => a.id !== assignment.id))
            showToast('Removal staged — confirm Save to apply.', 'success')
            return
        }
        try {
            await deleteAssignment(assignment.id)
            showToast('Assignment removed.', 'success')
            const assignData = await fetchAssignmentsForVehicle(vehicleId)
            setAssignments(assignData)
        } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to remove assignment', 'error')
        }
    }

    async function handleMarkComplete(assignment: VehicleAssignment) {
        if (staged) {
            setPendingOps(ops => [...ops, { type: 'complete', assignmentId: assignment.id }])
            setAssignments(as => as.map(a => a.id === assignment.id ? { ...a, status: 'completed', completed_at: new Date().toISOString() } : a))
            showToast('Completion staged — confirm Save to apply.', 'success')
            return
        }
        try {
            await completeAssignment(assignment.id)
            showToast(`Work marked complete for ${assignment.users?.full_name || 'technician'}.`, 'success')
            const assignData = await fetchAssignmentsForVehicle(vehicleId)
            setAssignments(assignData)
        } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to update assignment', 'error')
        }
    }

    // Staged mode: register commit/reset so the parent can apply or discard pending ops.
    async function commitPending() {
        for (const op of pendingOpsRef.current) {
            if (op.type === 'assign') await createAssignment(vehicleId, op.technicianId, op.specialty)
            else if (op.type === 'unassign') await deleteAssignment(op.assignmentId)
            else if (op.type === 'complete') await completeAssignment(op.assignmentId)
        }
        setPendingOps([])
        const assignData = await fetchAssignmentsForVehicle(vehicleId)
        setAssignments(assignData)
    }

    async function resetPending() {
        setPendingOps([])
        const assignData = await fetchAssignmentsForVehicle(vehicleId)
        setAssignments(assignData)
    }

    useEffect(() => {
        onCommitReady?.(staged ? commitPending : null)
        onResetReady?.(staged ? resetPending : null)
        return () => { onCommitReady?.(null); onResetReady?.(null) }
    }, [staged])

    // Exiting edit mode without committing (e.g. Back button) must not leave stale optimistic rows.
    useEffect(() => {
        if (!staged && pendingOpsRef.current.length > 0) {
            setPendingOps([])
            fetchAssignmentsForVehicle(vehicleId).then(setAssignments).catch(() => {})
        }
    }, [staged])

    const panelCard = isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-zinc-50 border-zinc-200'
    const labelClass = isDark ? 'text-zinc-400' : 'text-zinc-500'

    return (
        <div>
            <h3 className={`text-sm font-semibold mb-6 pb-4 border-b ${isDark ? 'border-zinc-800/50 text-white' : 'border-zinc-200 text-zinc-900'}`}>
                Third-Party Work Assignments ({assignments.length})
            </h3>

            {loading ? (
                <p className={`text-[13px] font-medium ${labelClass}`}>Loading assignments…</p>
            ) : (
                <div className="space-y-4">
                    {assignments.length === 0 ? (
                        <p className={`text-[13px] font-medium ${labelClass}`}>No third-party technicians assigned to this vehicle yet.</p>
                    ) : (
                        <div className="space-y-3">
                            {assignments.map((a) => {
                                const photos = photosFor(a.id)
                                const hasEvidence = photos.length > 0
                                return (
                                <div key={a.id} className={`border rounded-xl p-4 flex flex-col gap-3 ${panelCard}`}>
                                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className={`text-sm font-semibold truncate ${isDark ? 'text-white' : 'text-zinc-900'}`}>
                                                {a.users?.full_name || 'Technician'}
                                                {a.specialty && (
                                                    <span className={`ml-2 text-xs font-semibold px-2 py-0.5 rounded-md border ${isDark ? 'bg-brand-950 text-brand-300 border-brand-800' : 'bg-brand-50 text-brand-600 border-brand-200'}`}>
                                                        {a.specialty}
                                                    </span>
                                                )}
                                            </p>
                                            <p className={`text-xs mt-1 ${labelClass}`}>
                                                {a.status === 'completed'
                                                    ? `Completed ${a.completed_at ? new Date(a.completed_at).toLocaleString() : ''}`
                                                    : `Assigned ${new Date(a.created_at).toLocaleString()}`}
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap gap-2 shrink-0">
                                            {!readOnly && a.status === 'assigned' && (
                                                <button
                                                    onClick={() => handleMarkComplete(a)}
                                                    disabled={!hasEvidence}
                                                    title={hasEvidence ? 'Mark this part complete' : 'Attach at least one work photo before completing'}
                                                    className={`px-3 py-2 rounded-lg text-[13px] font-semibold transition-colors ${hasEvidence
                                                        ? 'bg-brand-600 hover:bg-brand-500 text-white cursor-pointer'
                                                        : isDark ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed' : 'bg-zinc-200 text-zinc-500 dark:text-zinc-400 cursor-not-allowed'}`}
                                                >
                                                    <Icon name="check" /> Mark Part Complete
                                                </button>
                                            )}
                                            {!readOnly && !(finalCheck && a.status === 'completed') && (
                                                <button
                                                    onClick={() => (staged ? handleUnassign(a) : setRemoveTarget(a))}
                                                    className={`px-3 py-2 rounded-lg text-[13px] font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200'}`}
                                                    title="Remove assignment"
                                                >
                                                    Remove
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* Work evidence attached by the third-party technician */}
                                    {hasEvidence ? (
                                        <div className="flex items-center gap-2 flex-wrap">
                                            {photos.map(ph => (
                                                <button
                                                    key={ph.id}
                                                    onClick={() => setPreviewUrl(ph.file_url)}
                                                    className={`w-16 h-16 rounded-lg overflow-hidden border cursor-pointer hover:opacity-80 transition-opacity ${isDark ? 'border-zinc-700' : 'border-zinc-300'}`}
                                                    title="View work photo"
                                                >
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    <img src={fileSrc(ph.file_url)} alt="Third-party work evidence" className="w-full h-full object-cover" />
                                                </button>
                                            ))}
                                            <span className={`text-xs font-semibold ${labelClass}`}>{photos.length} photo{photos.length > 1 ? 's' : ''} attached</span>
                                        </div>
                                    ) : (
                                        <div className={`rounded-lg border px-3 py-2 text-xs font-semibold ${isDark ? 'border-amber-800 bg-amber-950/40 text-amber-300' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
                                            <Icon name="alert" /> Photo evidence required — technician must attach a work photo{a.status === 'assigned' ? ' before this part can be completed' : ''}
                                        </div>
                                    )}
                                </div>
                                )
                            })}
                        </div>
                    )}

                    {readOnly ? (
                        <p className={`text-xs font-medium ${labelClass}`}>{released ? 'View only. This vehicle is finished.' : 'View-only — enable Edit Details to manage assignments.'}</p>
                    ) : finalCheck ? (
                        <p className={`text-xs font-medium ${labelClass}`}>This vehicle is completed. Finished jobs are locked; unfinished jobs must be completed or removed before Road Ready.</p>
                    ) : (
                        <div className={`border rounded-xl p-4 flex flex-col sm:flex-row gap-3 sm:items-center ${panelCard}`}>
                        <div className="flex-1 min-w-0">
                            <p className={`text-xs font-semibold mb-1.5 ${labelClass}`}>Assign a third-party technician</p>
                            {availableTechs.length === 0 ? (
                                <p className="text-[13px] font-medium text-zinc-500">
                                    {techs.length === 0
                                        ? 'No third-party technicians exist yet. Create one in Staff Management (Role: Technician → Type: Third-Party).'
                                        : 'All third-party technicians are already assigned to this vehicle.'}
                                </p>
                            ) : (
                                <select
                                    value={selectedTechId}
                                    onChange={(e) => setSelectedTechId(e.target.value)}
                                    className={`w-full border rounded-lg p-2.5 text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer ${isDark ? 'bg-zinc-950 border-zinc-700 text-white' : 'bg-white border-zinc-300 text-zinc-800'}`}
                                >
                                    <option value="">Select technician…</option>
                                    {availableTechs.map((t) => (
                                        <option key={t.id} value={t.id}>
                                            {t.full_name || t.username}{t.specialty ? ` — ${t.specialty}` : ''}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>
                        {availableTechs.length > 0 && (
                            <button
                                onClick={handleAssign}
                                className="bg-brand-600 hover:bg-brand-500 text-white px-4 py-2.5 rounded-lg text-[13px] font-semibold cursor-pointer transition-colors shrink-0"
                            >
                                + Assign
                            </button>
                        )}
                    </div>
                    )}
                </div>
            )}

            {removeTarget && (
                <ConfirmModal
                    title="Remove Assignment"
                    message={`Remove ${removeTarget.users?.full_name || 'this technician'}'s job from ${vehiclePlate}? This cannot be undone.`}
                    confirmText="Remove Job"
                    confirmVariant="danger"
                    onConfirm={() => { const target = removeTarget; setRemoveTarget(null); handleUnassign(target) }}
                    onCancel={() => setRemoveTarget(null)}
                    isDark={isDark}
                />
            )}

            {previewUrl && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" onClick={() => setPreviewUrl(null)}>
                    <div className="max-h-full max-w-full overflow-auto" onClick={(e) => e.stopPropagation()}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={fileSrc(previewUrl)} alt="Third-party work evidence" className="max-h-[85vh] rounded-xl border border-zinc-700" />
                        <button
                            onClick={() => setPreviewUrl(null)}
                            className="mt-3 w-full py-2.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-[13px] font-semibold cursor-pointer"
                        >
                            Close preview
                        </button>
                    </div>
                </div>
            )}
        </div>
    )
}
