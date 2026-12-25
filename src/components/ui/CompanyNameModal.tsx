"use client"

import { useState } from 'react'

type CompanyNameModalProps = {
    title: string
    initialName: string
    isDark: boolean
    accent?: 'purple' | 'blue'
    onSave: (name: string) => void
    onClose: () => void
}

export default function CompanyNameModal({ title, initialName, isDark, accent = 'purple', onSave, onClose }: CompanyNameModalProps) {
    const [name, setName] = useState(initialName)

    const accentText = accent === 'blue' ? 'text-brand-700 dark:text-brand-400' : 'text-brand-700 dark:text-brand-400'
    const accentButton = accent === 'blue' ? 'bg-brand-600 hover:bg-brand-500' : 'bg-brand-600 hover:bg-brand-500'

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className={`absolute inset-0 ${isDark ? 'bg-black/70' : 'bg-black/40'} backdrop-blur-sm`} onClick={onClose} />
            <div className={`relative w-full max-w-sm rounded-xl border p-6 ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-zinc-200'}`}>
                <h3 className={`text-base font-semibold tracking-tight mb-4 ${isDark ? 'text-white' : 'text-zinc-900'}`}>{title}</h3>
                <input
                    type="text"
                    value={name}
                    autoFocus
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') onSave(name.trim()) }}
                    placeholder="Company name"
                    className={`w-full border rounded-xl px-4 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-brand-500 focus:outline-none ${isDark ? 'bg-zinc-950 border-zinc-700 text-white placeholder-zinc-500' : 'bg-white border-zinc-200 text-zinc-800 placeholder-zinc-400'}`}
                />
                <div className="flex gap-2 mt-5">
                    <button
                        onClick={() => onSave(name.trim())}
                        disabled={!name.trim()}
                        className={`flex-1 ${accentButton} disabled:opacity-40 text-white px-4 py-2.5 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer`}
                    >
                        Save
                    </button>
                    <button
                        onClick={onClose}
                        className={`flex-1 px-4 py-2.5 rounded-xl text-[13px] font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border-zinc-200'}`}
                    >
                        Cancel
                    </button>
                </div>
                <p className={`mt-3 text-xs font-medium ${accentText}`}>Changing the name updates it everywhere it is shown.</p>
            </div>
        </div>
    )
}
