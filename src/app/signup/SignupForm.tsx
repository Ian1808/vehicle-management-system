"use client"

import { useState } from 'react'
import { createClient } from '@/utils/supabase/client'
import { useTheme } from '@/lib/theme'
import Link from 'next/link'
import Icon from '@/components/ui/Icon'

type Toast = { message: string; type: 'success' | 'error' }

export default function SignupForm() {
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [fullName, setFullName] = useState('')
    const [username, setUsername] = useState('')
    const [role, setRole] = useState('front_desk')
    const [loading, setLoading] = useState(false)
    const [toast, setToast] = useState<Toast | null>(null)
    const { setTheme, isDark } = useTheme()

    const supabase = createClient()

    function showToast(message: string, type: 'success' | 'error') {
        setToast({ message, type })
        setTimeout(() => setToast(null), 4000)
    }

    async function handleSignup(e: React.FormEvent) {
        e.preventDefault()
        setLoading(true)

        const { data: authData, error: authError } = await supabase.auth.signUp({
            email,
            password,
            // The auth trigger reads these to build the profile row. Sending them keeps
            // the row shaped like a real staff profile (username, not the email string).
            options: {
                data: {
                    username: username.trim().toLowerCase(),
                    full_name: fullName.trim(),
                    role,
                },
            },
        })

        if (authError || !authData.user) {
            showToast(authError?.message || 'Registration failed.', 'error')
            setLoading(false)
            return
        }

        // Upsert (not insert): the auth trigger may already have created this user's row,
        // and an insert would collide on the primary key.
        const { error: profileError } = await supabase.from('users').upsert([
            {
                id: authData.user.id,
                email,
                username,
                full_name: fullName,
                role,
            }
        ], { onConflict: 'id' })

        if (profileError) {
            showToast(profileError.message, 'error')
            setLoading(false)
            return
        }

        showToast('Account registered successfully! Redirecting...', 'success')
        setTimeout(() => {
            window.location.href = '/login'
        }, 1500)
    }

    const bgClass = isDark ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-zinc-900'
    const cardClass = isDark ? 'text-zinc-100' : 'text-zinc-900'
    const inputClass = isDark ? 'bg-zinc-900 border-zinc-600 text-white placeholder-zinc-400' : 'bg-white border-zinc-400 text-zinc-900 placeholder-zinc-500'
    const labelClass = isDark ? 'text-zinc-400' : 'text-zinc-600'

    return (
        <main className={`min-h-screen flex items-center justify-center p-4 relative transition-colors duration-200 ${bgClass}`}>
            <button
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
                className={`absolute top-6 right-6 p-2.5 rounded-lg text-[13px] font-semibold border cursor-pointer ${isDark ? 'border-zinc-700 bg-zinc-800 text-zinc-300' : 'border-zinc-200 bg-white text-zinc-700'}`}
            >
                {isDark ? 'Day Mode' : 'Night Mode'}
            </button>

            {toast && (
                <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50">
                    <div className={`px-5 py-3 rounded-lg text-sm font-medium flex items-center gap-3 border ${toast.type === 'success' ? isDark
                            ? 'bg-emerald-900 text-emerald-100 border-emerald-700'
                            : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : isDark
                                ? 'bg-rose-900 text-rose-100 border-rose-700'
                                : 'bg-rose-100 text-rose-800 border-rose-300'
                        }`}>
                        <Icon name={toast.type === 'success' ? 'check' : 'alert'} />
                        <span>{toast.message}</span>
                    </div>
                </div>
            )}

            <div className={`max-w-sm w-full ${cardClass}`}>
                <div className="mb-6">
                    <h1 className="text-3xl font-semibold tracking-tight">Staff Registration</h1>
                    <p className={`text-[15px] mt-1.5 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>Create a workshop account</p>
                </div>

                <form onSubmit={handleSignup} className="space-y-4">
                    <div>
                        <label className={`block text-sm font-medium mb-1.5 ${labelClass}`}>Full Name</label>
                        <input type="text" required placeholder="John Doe" value={fullName} onChange={(e) => setFullName(e.target.value)} className={`w-full border rounded-lg h-12 px-3.5 text-base ${inputClass}`} />
                    </div>

                    <div>
                        <label className={`block text-sm font-medium mb-1.5 ${labelClass}`}>Username</label>
                        <input type="text" required placeholder="johndoe" value={username} onChange={(e) => setUsername(e.target.value)} className={`w-full border rounded-lg h-12 px-3.5 text-base ${inputClass}`} />
                    </div>

                    <div>
                        <label className={`block text-sm font-medium mb-1.5 ${labelClass}`}>Email Address</label>
                        <input type="email" required placeholder="staff@workshop.com" value={email} onChange={(e) => setEmail(e.target.value)} className={`w-full border rounded-lg h-12 px-3.5 text-base ${inputClass}`} />
                    </div>

                    <div>
                        <label className={`block text-sm font-medium mb-1.5 ${labelClass}`}>Password</label>
                        <input type="password" required placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className={`w-full border rounded-lg h-12 px-3.5 text-base ${inputClass}`} />
                    </div>

                    <div>
                        <label className={`block text-sm font-medium mb-1.5 ${labelClass}`}>Role Assignment</label>
                        <select value={role} onChange={(e) => setRole(e.target.value)} className={`w-full border rounded-lg p-3 text-sm font-semibold cursor-pointer ${inputClass}`}>
                            <option value="front_desk">Front Desk Staff</option>
                            <option value="technician">Workshop Technician</option>
                        </select>
                    </div>

                    <button type="submit" disabled={loading} className="w-full bg-brand-600 hover:bg-brand-500 text-white font-semibold h-12 px-4 rounded-lg text-base transition-colors mt-2 disabled:opacity-50 cursor-pointer">
                        {loading ? 'Registering...' : 'Complete Registration'}
                    </button>
                </form>

                <div className={`mt-6 text-center text-[13px] font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
                    Already have an account?{' '}
                    <Link href="/login" className="text-brand-600 dark:text-brand-300 hover:underline font-semibold">Sign In</Link>
                </div>
            </div>
        </main>
    )
}