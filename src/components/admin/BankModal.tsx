"use client"

import { useState } from 'react'

export type BankPayload = {
    bankName: string
    acceptsBer: boolean
    acceptsRefinance: boolean
    notes: string
}

export type BankRecord = {
    id: string
    bank_name: string
    accepts_ber: boolean
    accepts_refinance: boolean
    notes: string
    updated_at: string
}

type BankModalProps = {
    isDark: boolean
    editingBank: BankRecord | null
    onSubmit: (payload: BankPayload) => Promise<boolean>
    onClose: () => void
}

export default function BankModal({ isDark, editingBank, onSubmit, onClose }: BankModalProps) {
    const [bankName, setBankName] = useState(editingBank?.bank_name || '')
    const [acceptsBer, setAcceptsBer] = useState(Boolean(editingBank?.accepts_ber))
    const [acceptsRefinance, setAcceptsRefinance] = useState(Boolean(editingBank?.accepts_refinance))
    const [notes, setNotes] = useState(editingBank?.notes || '')
    const [saving, setSaving] = useState(false)

    const inputClass = `w-full border rounded-lg p-3 text-[13px] font-medium focus:ring-2 focus:ring-brand-500 focus:outline-none ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-200 text-zinc-800'}`
    const labelClass = `block text-[13px] font-semibold mb-1.5 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault()
        setSaving(true)
        const ok = await onSubmit({ bankName, acceptsBer, acceptsRefinance, notes })
        setSaving(false)
        if (ok) onClose()
    }

    return (
        <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto py-10">
            <div className={`border rounded-xl shadow-xl max-w-md w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-100 text-zinc-900'}`}>
                <div className="flex justify-between items-center mb-6">
                    <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-zinc-900'}`}>
                        {editingBank ? 'Edit Bank Policy' : 'Add New Panel Bank'}
                    </h3>
                    <button onClick={onClose} className={`rounded-full w-8 h-8 flex items-center justify-center font-semibold text-lg transition-colors cursor-pointer ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-500'}`}>&times;</button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className={labelClass}>Bank Name *</label>
                        <input type="text" required placeholder="e.g. Maybank / CIMB" value={bankName} onChange={(e) => setBankName(e.target.value)} className={inputClass} />
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2">
                        <label className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-zinc-50 border-zinc-200'}`}>
                            <input type="checkbox" checked={acceptsBer} onChange={(e) => setAcceptsBer(e.target.checked)} className="w-4 h-4 rounded text-brand-600 focus:ring-brand-500 cursor-pointer" />
                            <span className="text-[13px] font-semibold">Accepts BER</span>
                        </label>
                        <label className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-zinc-50 border-zinc-200'}`}>
                            <input type="checkbox" checked={acceptsRefinance} onChange={(e) => setAcceptsRefinance(e.target.checked)} className="w-4 h-4 rounded text-brand-600 focus:ring-brand-500 cursor-pointer" />
                            <span className="text-[13px] font-semibold">Accepts Refinance</span>
                        </label>
                    </div>

                    <div>
                        <label className={labelClass}>Internal Admin Notes / Criteria</label>
                        <textarea rows={3} placeholder="e.g. Requires 3 months seasoning and original grant..." value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4">
                        <button type="button" onClick={onClose} className={`px-5 py-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer border ${isDark ? 'text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border-zinc-700' : 'text-zinc-600 bg-zinc-100 hover:bg-zinc-200 border-zinc-200'}`}>Cancel</button>
                        <button type="submit" disabled={saving} className="px-5 py-2.5 bg-brand-600 hover:bg-brand-500 text-white rounded-lg text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-60">
                            {saving ? 'Saving…' : 'Save Bank Record'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}
