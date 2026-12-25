"use client"

import { useState } from 'react'
import ChangePasswordButton from '@/components/ui/ChangePasswordButton'
import Icon from '@/components/ui/Icon'
import { ROLE_OPTIONS } from '@/lib/roles'

export type AccountSettingsPayload = {
    fullName: string
    username: string
}

type AccountSettingsModalProps = {
    isDark: boolean
    theme: 'dark' | 'light'
    setTheme: (t: 'dark' | 'light') => void
    title: string
    subtitle: string
    email: string
    username: string
    fullName: string
    accent?: 'blue' | 'purple'
    role?: string
    companyName?: string
    showLandingModule?: boolean
    landingOptions?: { value: string; label: string }[]
    defaultLandingLabel?: string
    onClose: () => void
    onSave: (payload: AccountSettingsPayload) => Promise<{ ok: boolean; error?: string }>
}

const ACCENT_STYLES = {
    blue: {
        active: 'bg-brand-600 text-white border-brand-500',
        ring: 'focus:ring-brand-500',
        hover: 'hover:text-brand-500',
    },
    purple: {
        active: 'bg-brand-600 text-white border-brand-500',
        ring: 'focus:ring-brand-500',
        hover: 'hover:text-brand-500',
    },
} as const

export default function AccountSettingsModal({
    isDark,
    theme,
    setTheme,
    title,
    subtitle,
    email,
    username,
    fullName,
    accent = 'blue',
    role,
    companyName,
    showLandingModule = false,
    landingOptions = [],
    defaultLandingLabel = 'Manager Dashboard',
    onClose,
    onSave,
}: AccountSettingsModalProps) {
    const accentStyles = ACCENT_STYLES[accent]

    const [fullNameInput, setFullNameInput] = useState(fullName)
    const [usernameInput, setUsernameInput] = useState(username)
    const [landingModule, setLandingModule] = useState(() => (typeof window !== 'undefined' ? window.localStorage.getItem('vms-landing-module') || '' : ''))
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)

    const inputClass = `w-full border rounded-lg p-3 text-[13px] font-medium focus:ring-2 ${accentStyles.ring} focus:outline-none ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-200 text-zinc-800'}`
    const disabledClass = `w-full border rounded-lg p-3 text-[13px] font-medium cursor-not-allowed ${isDark ? 'bg-zinc-950 border-zinc-800 text-zinc-500' : 'bg-zinc-100 border-zinc-200 text-zinc-500'}`
    const labelClass = `block text-xs font-semibold mb-1.5 ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault()
        setError('')
        if (!usernameInput.trim() || !fullNameInput.trim()) {
            setError('Full name and username are required.')
            return
        }
        setSaving(true)
        const result = await onSave({
            fullName: fullNameInput,
            username: usernameInput.trim(),
        })
        setSaving(false)
        if (result.ok) {
            if (showLandingModule) {
                window.localStorage.setItem('vms-landing-module', landingModule)
            }
            onClose()
        }
        else setError(result.error || 'Failed to update settings.')
    }

    return (
        <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto py-10">
            <div className={`border rounded-xl shadow-xl max-w-lg w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-100 text-zinc-900'}`}>
                <div className="flex justify-between items-center mb-6">
                    <div>
                        <h3 className={`text-xl font-semibold ${isDark ? 'text-white' : 'text-zinc-900'}`}>{title}</h3>
                        <p className={`text-[13px] mt-0.5 font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>{subtitle}</p>
                    </div>
                    <button onClick={onClose} className={`rounded-full w-8 h-8 flex items-center justify-center font-semibold text-lg transition-colors cursor-pointer ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-500'}`}>&times;</button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    {(role || companyName) && (
                        <div className={`p-4 rounded-xl border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-zinc-50 border-zinc-200'}`}>
                            <label className={`block text-xs font-semibold mb-2 ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>Signed In As</label>
                            <div className="flex flex-wrap gap-2">
                                {role && (
                                    <span className={`px-3 py-1.5 rounded-md text-xs font-semibold border ${isDark ? 'bg-zinc-900 text-zinc-200 border-zinc-700' : 'bg-white text-zinc-700 border-zinc-200'}`}>
                                        {ROLE_OPTIONS.find((option) => option.value === role)?.label ?? role}
                                    </span>
                                )}
                                {companyName && (
                                    <span className={`px-3 py-1.5 rounded-md text-xs font-semibold border ${isDark ? 'bg-zinc-900 text-zinc-200 border-zinc-700' : 'bg-white text-zinc-700 border-zinc-200'}`}>
                                        <Icon name="building" /> {companyName}
                                    </span>
                                )}
                            </div>
                        </div>
                    )}

                    <div className={`p-4 rounded-xl border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-zinc-50 border-zinc-200'}`}>
                        <label className={`block text-xs font-semibold mb-2 ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>Interface Theme Mode</label>
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={() => setTheme('light')}
                                className={`py-2.5 px-4 rounded-lg text-[13px] font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer border ${theme === 'light' ? accentStyles.active : isDark ? 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:bg-zinc-800' : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-100'}`}
                            >
                                <Icon name="sun" /> Day Mode
                            </button>
                            <button
                                type="button"
                                onClick={() => setTheme('dark')}
                                className={`py-2.5 px-4 rounded-lg text-[13px] font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer border ${theme === 'dark' ? accentStyles.active : isDark ? 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:bg-zinc-800' : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-100'}`}
                            >
                                <Icon name="moon" /> Night Mode
                            </button>
                        </div>
                    </div>

                    {showLandingModule && (
                        <div className={`p-4 rounded-xl border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-zinc-50 border-zinc-200'}`}>
                            <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>Default Landing Module</label>
                            <p className={`text-xs mb-2 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>Which module to open first after signing in.</p>
                            <select value={landingModule} onChange={(e) => setLandingModule(e.target.value)} className={`w-full border rounded-lg p-3 text-[13px] font-semibold cursor-pointer ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-200 text-zinc-800'}`}>
                                <option value="">{defaultLandingLabel} (Default)</option>
                                {landingOptions.map(o => (
                                    <option key={o.value} value={o.value}>{o.label}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass}>Email (Locked)</label>
                            <input type="text" disabled value={email} className={disabledClass} />
                        </div>
                        <div>
                            <label className={labelClass}>Username (Login Handle)</label>
                            <input type="text" required value={usernameInput} onChange={(e) => setUsernameInput(e.target.value)} className={inputClass} />
                        </div>
                    </div>

                    <div>
                        <label className={labelClass}>Full Name *</label>
                        <input type="text" required value={fullNameInput} onChange={(e) => setFullNameInput(e.target.value)} className={inputClass} />
                    </div>

                    <div className={`pt-4 border-t ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}>
                        <ChangePasswordButton isDark={isDark} accent={accent} />
                    </div>

                    <div className={`p-4 rounded-xl border ${isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-zinc-50 border-zinc-200'}`}>
                        <div className="flex items-center gap-2.5 mb-2">
                            <span className="text-base"><Icon name="car" /></span>
                            <div>
                                <label className={`block text-xs font-semibold ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>About This App</label>
                                <p className={`text-xs font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>Vehicle Management System · Version 2.0.0</p>
                            </div>
                        </div>
                        <p className={`text-[13px] leading-relaxed ${isDark ? 'text-zinc-300' : 'text-zinc-600'}`}>
                            Manages vehicle intake and registration, repair photo evidence, OCR grant scanning, panel banks &amp; insurance, company staff and financial overviews across multiple companies.
                        </p>
                    </div>

                    {error && (
                        <div className={`px-4 py-3 rounded-xl border text-[13px] font-semibold ${isDark ? 'bg-rose-950 border-rose-800 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
                            <Icon name="alert" /> {error}
                        </div>
                    )}

                    <div className={`flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}>
                        <button type="button" onClick={onClose} className={`px-5 py-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer border ${isDark ? 'text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border-zinc-700' : 'text-zinc-600 bg-zinc-100 hover:bg-zinc-200 border-zinc-200'}`}>Cancel</button>
                        <button type="submit" disabled={saving} className={`px-5 py-2.5 text-white rounded-lg text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${accent === 'blue' ? 'bg-brand-600 hover:bg-brand-500' : 'bg-brand-600 hover:bg-brand-500'}`}>
                            {saving ? 'Saving…' : 'Save Changes'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}
