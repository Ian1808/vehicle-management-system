"use client"

import { useState } from 'react'

export type InsurancePanelPayload = {
    name: string
    notes: string
}

export type InsurancePanelRecord = {
    id: string
    name: string
    notes: string | null
    updated_at: string
    company_id?: string | null
    companies?: { name: string } | null
}

type InsurancePanelModalProps = {
    isDark: boolean
    editing: InsurancePanelRecord | null
    onSubmit: (payload: InsurancePanelPayload) => Promise<boolean>
    onClose: () => void
}

export default function InsurancePanelModal({ isDark, editing, onSubmit, onClose }: InsurancePanelModalProps) {
    const [name, setName] = useState(editing?.name || '')
    const [notes, setNotes] = useState(editing?.notes || '')
    const [saving, setSaving] = useState(false)

    const inputClass = `w-full border rounded-lg p-3 text-[13px] font-medium focus:ring-2 focus:ring-brand-500 focus:outline-none ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-200 text-zinc-800'}`
    const labelClass = `block text-[13px] font-semibold mb-1.5 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault()
        setSaving(true)
        const ok = await onSubmit({ name, notes })
        setSaving(false)
        if (ok) onClose()
    }

    return (
        <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto py-10">
            <div className={`border rounded-xl shadow-xl max-w-md w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-100 text-zinc-900'}`}>
                <div className="flex justify-between items-center mb-6">
                    <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-zinc-900'}`}>
                        {editing ? 'Edit Insurance Panel' : 'Add New Insurance Panel'}
                    </h3>
                    <button onClick={onClose} className={`rounded-full w-8 h-8 flex items-center justify-center font-semibold text-lg transition-colors cursor-pointer ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-500'}`}>&times;</button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className={labelClass}>Insurance Panel Name *</label>
                        <input type="text" required placeholder="e.g. Allianz / Etiqa / Zurich" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
                    </div>

                    <div>
                        <label className={labelClass}>Internal Notes / Criteria</label>
                        <textarea rows={3} placeholder="e.g. Prefers in-house assessment before approval..." value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4">
                        <button type="button" onClick={onClose} className={`px-5 py-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer border ${isDark ? 'text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border-zinc-700' : 'text-zinc-600 bg-zinc-100 hover:bg-zinc-200 border-zinc-200'}`}>Cancel</button>
                        <button type="submit" disabled={saving} className="px-5 py-2.5 bg-brand-600 hover:bg-brand-500 text-white rounded-lg text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-60">
                            {saving ? 'Saving…' : 'Save Panel'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}
