"use client"

import { useState } from 'react'
import { ROLE_OPTIONS, type Role } from '@/lib/roles'

export type StaffUserPayload = {
    fullName: string
    username: string
    email: string
    password: string
    role: string
    companyId?: string | null
    technicianType?: string
    specialty?: string
}

type StaffUserModalProps = {
    isDark: boolean
    onSubmit: (payload: StaffUserPayload) => Promise<boolean>
    onClose: () => void
    companies?: { id: string; name: string }[]
    fixedCompanyId?: string | null
    allowRoles?: Role[]
    title?: string
    subtitle?: string
    submitLabel?: string
}

export default function StaffUserModal({
    isDark,
    onSubmit,
    onClose,
    companies = [],
    fixedCompanyId,
    allowRoles = ['admin', 'manager', 'front_desk', 'technician'],
    title = 'Register New Staff Member',
    subtitle = 'Create credentials and assign initial operational permissions.',
    submitLabel = 'Create Staff Account',
}: StaffUserModalProps) {
    const [fullName, setFullName] = useState('')
    const [username, setUsername] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [role, setRole] = useState<string>(allowRoles.includes('front_desk') ? 'front_desk' : allowRoles[0])
    const [companyId, setCompanyId] = useState<string>(fixedCompanyId || (companies[0]?.id ?? ''))
    const [technicianType, setTechnicianType] = useState<string>('inhouse')
    const [specialty, setSpecialty] = useState('')
    const [saving, setSaving] = useState(false)

    const inputClass = `w-full border rounded-lg p-3 text-[13px] font-medium focus:ring-2 focus:ring-brand-500 focus:outline-none ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-200 text-zinc-800'}`
    const labelClass = `block text-[13px] font-semibold mb-1.5 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`

    const roleOptions = ROLE_OPTIONS.filter(r => allowRoles.includes(r.value))

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault()
        setSaving(true)
        const ok = await onSubmit({ fullName, username, email, password, role, companyId: fixedCompanyId || companyId || null, technicianType, specialty })
        setSaving(false)
        if (ok) onClose()
    }

    return (
        <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto py-10">
            <div className={`border rounded-xl shadow-xl max-w-md w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-100 text-zinc-900'}`}>
                <div className="flex justify-between items-center mb-6">
                    <div>
                        <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-zinc-900'}`}>{title}</h3>
                        <p className={`text-[13px] mt-0.5 font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>{subtitle}</p>
                    </div>
                    <button onClick={onClose} className={`rounded-full w-8 h-8 flex items-center justify-center font-semibold text-lg transition-colors cursor-pointer ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-500'}`}>&times;</button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className={labelClass}>Full Name *</label>
                        <input type="text" required placeholder="e.g. Ahmad bin Ali" value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
                    </div>

                    <div>
                        <label className={labelClass}>Username *</label>
                        <input type="text" required placeholder="e.g. ahmad" value={username} onChange={(e) => setUsername(e.target.value)} className={inputClass} />
                    </div>

                    <div>
                        <label className={labelClass}>Staff Email *</label>
                        <input type="email" required placeholder="staff@workshop.com" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
                    </div>

                    <div>
                        <label className={labelClass}>Temporary Password *</label>
                        <input type="password" required placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
                    </div>

                    <div>
                        <label className={labelClass}>Role Assignment *</label>
                        <select
                            value={role}
                            onChange={(e) => setRole(e.target.value)}
                            className={`w-full border rounded-lg p-3 text-[13px] font-semibold focus:ring-2 focus:ring-brand-500 focus:outline-none cursor-pointer capitalize ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-200 text-zinc-800'}`}
                        >
                            {roleOptions.map((r) => (
                                <option key={r.value} value={r.value}>{r.label}</option>
                            ))}
                        </select>
                    </div>

                    {role === 'technician' && (
                        <div className="space-y-4">
                            <div>
                                <label className={labelClass}>Technician Type *</label>
                                <select
                                    value={technicianType}
                                    onChange={(e) => setTechnicianType(e.target.value)}
                                    className={`w-full border rounded-lg p-3 text-[13px] font-semibold focus:ring-2 focus:ring-brand-500 focus:outline-none cursor-pointer capitalize ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-200 text-zinc-800'}`}
                                >
                                    <option value="inhouse">In-House Technician (vehicle repairs)</option>
                                    <option value="third_party">Third-Party Technician (specialist)</option>
                                </select>
                            </div>

                            {technicianType === 'third_party' && (
                                <div>
                                    <label className={labelClass}>Specialty (e.g. ECU, Wheel Alignment) *</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="e.g. ECU Technician"
                                        value={specialty}
                                        onChange={(e) => setSpecialty(e.target.value)}
                                        className={inputClass}
                                    />
                                </div>
                            )}
                        </div>
                    )}

                    {!fixedCompanyId && companies.length > 0 && (
                        <div>
                            <label className={labelClass}>Company *</label>
                            <select
                                value={companyId}
                                onChange={(e) => setCompanyId(e.target.value)}
                                className={`w-full border rounded-lg p-3 text-[13px] font-semibold focus:ring-2 focus:ring-brand-500 focus:outline-none cursor-pointer ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-200 text-zinc-800'}`}
                            >
                                {companies.map((c) => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    {fixedCompanyId && (
                        <div>
                            <label className={labelClass}>Company</label>
                            <input
                                type="text"
                                value={companies.find(c => c.id === fixedCompanyId)?.name || 'My Company'}
                                disabled
                                className={`w-full border rounded-lg p-3 text-[13px] font-semibold opacity-70 ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-200 text-zinc-800'}`}
                            />
                        </div>
                    )}

                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4">
                        <button type="button" onClick={onClose} className={`px-5 py-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer border ${isDark ? 'text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border-zinc-700' : 'text-zinc-600 bg-zinc-100 hover:bg-zinc-200 border-zinc-200'}`}>Cancel</button>
                        <button type="submit" disabled={saving} className="px-5 py-2.5 bg-brand-600 hover:bg-brand-500 text-white rounded-lg text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-60">
                            {saving ? 'Creating…' : submitLabel}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}
