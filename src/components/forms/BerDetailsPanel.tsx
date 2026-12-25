"use client"

import { useEffect, useState } from 'react'
import { errorMessage } from '@/lib/errors'
import {
    canEditClaim, canEditInspection, CLAIM_FIELDS, cleanDetails, detailsProblem, INSPECTION_FIELDS,
    INSPECTION_RESULT_LABELS, LOSS_TYPE_LABELS, TRANSFER_FIELDS, type BerDetails, type BerField,
} from '@/lib/berDetails'
import { fetchBerDetails, saveBerDetails } from '@/services/berDetailsService'
import { fetchVehicleStatus } from '@/services/vehicleService'
import { isReleased } from '@/lib/vehicleRules'

type FieldSpec = { key: BerField; label: string; placeholder?: string; type?: 'date'; options?: Record<string, string> }
type Values = Partial<Record<BerField, string>>

const CLAIM: FieldSpec[] = [
    { key: 'claim_number', label: 'Claim number' },
    { key: 'policy_number', label: 'Policy number' },
    { key: 'owner_name', label: 'Owner before the claim' },
    { key: 'accident_date', label: 'Accident date', type: 'date' },
    { key: 'adjuster_name', label: 'Adjuster' },
    { key: 'loss_type', label: 'Insurer’s decision', options: LOSS_TYPE_LABELS },
]

const INSPECTION: FieldSpec[] = [
    { key: 'inspection_centre', label: 'Inspection centre', placeholder: 'e.g. PUSPAKOM Shah Alam' },
    { key: 'inspection_date', label: 'Inspection date', type: 'date' },
    { key: 'inspection_result', label: 'Result', options: INSPECTION_RESULT_LABELS },
]

const TRANSFER: FieldSpec[] = [
    { key: 'insurer_papers_date', label: 'Insurer’s papers received', type: 'date' },
    { key: 'new_owner_name', label: 'New owner', placeholder: 'Workshop or buyer' },
    { key: 'transfer_date', label: 'JPJ transfer date', type: 'date' },
]

export type BerSection = 'claim' | 'inspection' | 'transfer'

type SectionSpec = {
    title: string
    /** Used in "Save … details" and "… details saved." */
    name: string
    fields: FieldSpec[]
    keys: BerField[]
    allowed: (role: string, status: string | null | undefined) => boolean
}

const SECTIONS: Record<BerSection, SectionSpec> = {
    claim: { title: 'Claim details', name: 'claim', fields: CLAIM, keys: CLAIM_FIELDS, allowed: canEditClaim },
    inspection: { title: 'Inspection after repair', name: 'inspection', fields: INSPECTION, keys: INSPECTION_FIELDS, allowed: canEditInspection },
    transfer: { title: 'Ownership transfer', name: 'transfer', fields: TRANSFER, keys: TRANSFER_FIELDS, allowed: canEditClaim },
}

// Local calendar day, not UTC: before 8 AM in Malaysia the UTC date is still yesterday.
function localToday(): string {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function toValues(details: BerDetails | null): Values {
    return Object.fromEntries([...CLAIM_FIELDS, ...INSPECTION_FIELDS, ...TRANSFER_FIELDS].map((key) => [key, details?.[key] ?? '']))
}

function displayValue(field: FieldSpec, value: string | undefined): string {
    if (!value) return 'Not entered'
    if (field.options) return field.options[value] ?? value
    if (field.type === 'date') {
        const [year, month, day] = value.split('-')
        return `${day}/${month}/${year}`
    }
    return value
}

type BerDetailsPanelProps = {
    vehicleId: string
    status: string
    role: string
    userId: string | null
    /** Which section is on screen. The panel stays mounted, so typed entries survive a tab switch. */
    section: BerSection | null
    showToast: (message: string, type: 'success' | 'error') => void
    /** The section's document upload, shown under its details. */
    attachment?: React.ReactNode
}

export default function BerDetailsPanel({ vehicleId, status, role, userId, section, showToast, attachment }: BerDetailsPanelProps) {
    const [saved, setSaved] = useState<Values>({})
    const [values, setValues] = useState<Values>({})
    const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading')
    const [loadError, setLoadError] = useState('')
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        let current = true
        fetchBerDetails(vehicleId)
            .then((details) => {
                if (!current) return
                setSaved(toValues(details))
                setValues(toValues(details))
                setLoadState('ready')
            })
            .catch((err) => {
                if (!current) return
                setLoadError(errorMessage(err, 'Could not load these details.'))
                setLoadState('failed')
            })
        return () => { current = false }
    }, [vehicleId])

    if (!section) return null
    if (loadState === 'loading') return <p className="pt-6 text-[15px] text-zinc-600 dark:text-zinc-400">Loading details…</p>

    const { title, name, fields, keys, allowed } = SECTIONS[section]
    const canEdit = loadState === 'ready' && allowed(role, status)
    const changed = keys.some((key) => (values[key] ?? '') !== (saved[key] ?? ''))

    async function handleSave(e: React.FormEvent) {
        e.preventDefault()
        const details = cleanDetails(values, keys)
        const problem = detailsProblem(details, localToday())
        if (problem) {
            showToast(problem, 'error')
            return
        }
        setSaving(true)
        try {
            // Re-read the stage, because this page can stay open after someone else moves the vehicle.
            if (!allowed(role, await fetchVehicleStatus(vehicleId))) {
                throw new Error('This vehicle has moved to another stage. Reload the page to see the latest.')
            }
            const stored = toValues(await saveBerDetails(vehicleId, details, userId))
            setSaved(stored)
            // Keep anything typed but not yet saved in the other sections.
            setValues((now) => ({ ...now, ...Object.fromEntries(keys.map((key) => [key, stored[key]])) }))
            showToast(`${name[0].toUpperCase()}${name.slice(1)} details saved.`, 'success')
        } catch (err) {
            showToast(errorMessage(err, 'Could not save. Please try again.'), 'error')
        } finally {
            setSaving(false)
        }
    }

    const hint = section === 'inspection' && role === 'front_desk' && !canEdit && !isReleased(status)
        ? 'You can fill this in once the repair is completed.'
        : null

    const inputClass = 'mt-1.5 block min-h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-[15px] text-zinc-900 focus:outline-none focus:ring-2 focus:ring-brand-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white'

    return (
        <div className="max-w-3xl pt-6">
            <h3 className="text-lg font-semibold">{title}</h3>
            {loadState === 'failed' && (
                <p role="alert" className="mt-2 text-[15px] text-rose-700 dark:text-rose-400">{loadError}</p>
            )}
            {loadState === 'ready' && hint && <p className="mt-1 text-[15px] text-zinc-600 dark:text-zinc-400">{hint}</p>}

            {loadState === 'ready' && (canEdit ? (
                <form onSubmit={handleSave} className="mt-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                        {fields.map((field) => (
                            <label key={field.key} className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                                {field.label}
                                {field.options ? (
                                    <select value={values[field.key] ?? ''} onChange={(e) => setValues({ ...values, [field.key]: e.target.value })} className={`${inputClass} cursor-pointer`}>
                                        <option value="">Not entered</option>
                                        {Object.entries(field.options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                    </select>
                                ) : (
                                    <input
                                        type={field.type ?? 'text'}
                                        maxLength={field.type ? undefined : 120}
                                        placeholder={field.placeholder}
                                        value={values[field.key] ?? ''}
                                        onChange={(e) => setValues({ ...values, [field.key]: e.target.value })}
                                        className={inputClass}
                                    />
                                )}
                            </label>
                        ))}
                    </div>
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                        <button type="submit" disabled={saving || !changed} className="min-h-11 cursor-pointer rounded-lg bg-brand-600 px-5 text-[15px] font-semibold text-white transition-colors hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-50">
                            {saving ? 'Saving…' : `Save ${name} details`}
                        </button>
                        {changed && !saving && <span className="text-sm font-medium text-brand-700 dark:text-brand-300">Not saved yet</span>}
                    </div>
                </form>
            ) : (
                <dl className="mt-4 rounded-xl border border-zinc-200 bg-white px-4 py-1 dark:border-zinc-800 dark:bg-zinc-900 sm:px-5">
                    {fields.map((field) => (
                        <div key={field.key} className="flex min-h-14 items-center justify-between gap-3 border-b border-zinc-200 py-2 last:border-0 dark:border-zinc-800">
                            <dt className="text-[15px] text-zinc-600 dark:text-zinc-400">{field.label}</dt>
                            <dd className="break-words text-right text-[15px] font-semibold">{displayValue(field, saved[field.key])}</dd>
                        </div>
                    ))}
                </dl>
            ))}

            {attachment && <div className="mt-6 max-w-sm">{attachment}</div>}
        </div>
    )
}
