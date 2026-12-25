"use client"

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { createClient } from '@/utils/supabase/client'
import Icon from '@/components/ui/Icon'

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

type ChangePasswordButtonProps = {
    isDark: boolean
    accent?: 'blue' | 'purple'
    onToast?: (message: string, type: 'success' | 'error') => void
}

/**
 * Universal Change Password button + modal.
 * Works anywhere: it always changes the CURRENTLY LOGGED IN user's password.
 * Verifies the current password by signing in, then updates the auth password.
 */
export default function ChangePasswordButton({ isDark, accent = 'blue', onToast }: ChangePasswordButtonProps) {
    const accentStyles = ACCENT_STYLES[accent]
    const [open, setOpen] = useState(false)
    const [currentPassword, setCurrentPassword] = useState('')
    const [newPassword, setNewPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [showText, setShowText] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState(false)
    const [saving, setSaving] = useState(false)

    const inputClass = `w-full border rounded-lg p-3 text-[13px] font-medium focus:ring-2 ${accentStyles.ring} focus:outline-none ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-zinc-50 border-zinc-200 text-zinc-800'}`
    const labelClass = `block text-xs font-semibold mb-1 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`

    function reset() {
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
        setShowText(false)
        setError('')
        setSuccess(false)
    }

    function close() {
        reset()
        setOpen(false)
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault()
        // This modal is rendered inside other modals' <form> elements in the React tree;
        // stop the synthetic submit event from bubbling up and triggering the parent form.
        e.stopPropagation()
        setError('')
        setSuccess(false)
        if (!currentPassword.trim()) {
            setError('Enter your current password.')
            return
        }
        if (!newPassword.trim()) {
            setError('Enter a new password.')
            return
        }
        if (newPassword !== confirmPassword) {
            setError('New passwords do not match.')
            return
        }
        setSaving(true)
        try {
            const supabase = createClient()
            const { data: { user }, error: userError } = await supabase.auth.getUser()
            if (userError || !user?.email) {
                setError('Not signed in.')
                setSaving(false)
                return
            }
            // Verify the current password before allowing the change.
            const { error: signInError } = await supabase.auth.signInWithPassword({
                email: user.email,
                password: currentPassword.trim(),
            })
            if (signInError) {
                setError('Incorrect current password.')
                setSaving(false)
                return
            }
            const { error: updateError } = await supabase.auth.updateUser({ password: newPassword.trim() })
            if (updateError) {
                setError(updateError.message)
                setSaving(false)
                return
            }
            setSaving(false)
            setSuccess(true)
            onToast?.('Password updated successfully.', 'success')
            setTimeout(() => close(), 900)
        } catch (err) {
            setSaving(false)
            setError(err instanceof Error ? err.message : 'Failed to update password.')
        }
    }

    return (
        <>
            <button
                type="button"
                onClick={() => { reset(); setOpen(true) }}
                className={`w-full border-2 border-dashed rounded-xl px-4 py-3 text-[13px] font-semibold transition-colors cursor-pointer ${isDark ? 'border-zinc-700 text-zinc-300 hover:border-brand-500 hover:text-brand-300 bg-zinc-950' : 'border-zinc-200 text-zinc-600 hover:border-brand-400 hover:text-brand-600 bg-zinc-50'}`}
            >
                <Icon name="key" /> Change Password
            </button>

            {open && typeof document !== 'undefined' && createPortal(
                <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-[70] overflow-y-auto py-10">
                    <div className={`border rounded-xl shadow-xl max-w-md w-full p-6 sm:p-8 ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-100 text-zinc-900'}`}>
                        <div className="flex justify-between items-start mb-4">
                            <div>
                                <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-zinc-900'}`}>Change Password</h3>
                                <p className={`text-[13px] mt-1 font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>Changes the password for the account you are signed in as.</p>
                            </div>
                            <button onClick={close} className={`rounded-full w-8 h-8 flex items-center justify-center font-semibold text-lg transition-colors cursor-pointer ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-500'}`}>&times;</button>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-3">
                            <div>
                                <label className={labelClass}>Current Password</label>
                                <div className="relative">
                                    <input
                                        type={showText ? 'text' : 'password'}
                                        placeholder="••••••••"
                                        value={currentPassword}
                                        onChange={(e) => setCurrentPassword(e.target.value)}
                                        className={`${inputClass} pr-10`}
                                        autoFocus
                                    />
                                    <button type="button" onClick={() => setShowText(!showText)} className={`absolute right-3 top-1/2 -translate-y-1/2 text-[13px] cursor-pointer ${isDark ? 'text-zinc-400 ' + accentStyles.hover : 'text-zinc-500 ' + accentStyles.hover}`}>
                                        <Icon name={showText ? 'eyeOff' : 'eye'} />
                                    </button>
                                </div>
                            </div>
                            <div>
                                <label className={labelClass}>New Password</label>
                                <div className="relative">
                                    <input
                                        type={showText ? 'text' : 'password'}
                                        placeholder="••••••••"
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        className={`${inputClass} pr-10`}
                                    />
                                    <button type="button" onClick={() => setShowText(!showText)} className={`absolute right-3 top-1/2 -translate-y-1/2 text-[13px] cursor-pointer ${isDark ? 'text-zinc-400 ' + accentStyles.hover : 'text-zinc-500 ' + accentStyles.hover}`}>
                                        <Icon name={showText ? 'eyeOff' : 'eye'} />
                                    </button>
                                </div>
                            </div>
                            <div>
                                <label className={labelClass}>Confirm New Password</label>
                                <input type={showText ? 'text' : 'password'} placeholder="••••••••" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={inputClass} />
                            </div>

                            {error && (
                                <div className={`px-4 py-3 rounded-xl border text-[13px] font-semibold ${isDark ? 'bg-rose-950 border-rose-800 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
                                    <Icon name="alert" /> {error}
                                </div>
                            )}
                            {success && (
                                <div className={`px-4 py-3 rounded-xl border text-[13px] font-semibold ${isDark ? 'bg-emerald-950 border-emerald-800 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
                                    <Icon name="check" /> Password updated successfully.
                                </div>
                            )}

                            <div className={`flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}>
                                <button type="button" onClick={close} className={`px-5 py-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer border ${isDark ? 'text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border-zinc-700' : 'text-zinc-600 bg-zinc-100 hover:bg-zinc-200 border-zinc-200'}`}>Cancel</button>
                                <button type="submit" disabled={saving} className={`px-5 py-2.5 text-white rounded-lg text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${accentStyles.active}`}>
                                    {saving ? 'Updating…' : 'Update Password'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>,
                document.body
            )}
        </>
    )
}
