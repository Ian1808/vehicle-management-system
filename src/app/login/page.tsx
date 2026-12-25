"use client"

import { useState } from 'react'
import { createClient } from '@/utils/supabase/client'
import { useTheme } from '@/lib/theme'
import Link from 'next/link'
import Icon from '@/components/ui/Icon'
import { PUBLIC_SIGNUP_ENABLED } from '@/lib/features'

type Toast = {
    message: string
    type: 'success' | 'error'
}

export default function LoginPage() {
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [loading, setLoading] = useState(false)
    const [toast, setToast] = useState<Toast | null>(null)
    const { setTheme, isDark } = useTheme()

    const supabase = createClient()

    function showToast(message: string, type: 'success' | 'error') {
        setToast({ message, type })
        setTimeout(() => setToast(null), 4000)
    }

    async function handleLogin(e: React.FormEvent) {
        e.preventDefault()
        setLoading(true)

        const identifier = email.trim()
        let loginEmail = identifier

        // Allow login by username: the server resolves the username to the account
        // email. This runs through an API route rather than reading public.users
        // from the browser, so row level security can stay enabled on that table
        // (a direct anon read would hand the whole staff roster to any visitor).
        if (!identifier.includes('@')) {
            try {
                const res = await fetch('/api/auth/resolve-login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ identifier }),
                })
                const payload = (await res.json().catch(() => ({}))) as { email?: string; message?: string }

                if (!res.ok || !payload.email) {
                    showToast(payload.message || 'Username not found. Please check your username.', 'error')
                    setLoading(false)
                    return
                }
                loginEmail = payload.email
            } catch {
                showToast('Could not reach the sign-in service. Check your connection and try again.', 'error')
                setLoading(false)
                return
            }
        }

        const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
            email: loginEmail,
            password,
        })

        if (authError || !authData.user) {
            showToast(authError?.message || 'Invalid email or password.', 'error')
            setLoading(false)
            return
        }

        // The last_login stamp (server-side, service role) lets the admin/manager staff
        // lists show a real "Last login". It runs alongside the role check so it does
        // not add to the wait, and it finishes before the redirect cancels requests.
        const [{ data: userData, error: userError }] = await Promise.all([
            supabase.from('users').select('role').eq('id', authData.user.id).single(),
            // Non-fatal: a failed stamp must never block the login.
            fetch('/api/auth/last-login', { method: 'POST' }).catch(() => null),
        ])

        if (userError || !userData) {
            showToast('User role profile not found in database.', 'error')
            setLoading(false)
            return
        }

        showToast('Login successful! Redirecting...', 'success')
        window.location.href = '/'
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
                    <div className={`px-5 py-3 rounded-lg text-sm font-medium flex items-center gap-3 border ${toast.type === 'success'
                            ? isDark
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
                <div className="mb-8">
                    <span className="mb-6 grid h-12 w-12 place-items-center rounded-xl bg-brand-600 text-white">
                        <Icon name="car" className="h-7 w-7" />
                    </span>
                    <h1 className="text-3xl font-semibold tracking-tight">Vehicle Management System</h1>
                    <p className={`text-[15px] mt-1.5 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>Sign in with your staff account</p>
                </div>

                <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                        <label className={`block text-sm font-medium mb-1.5 ${labelClass}`} htmlFor="login-identifier">Email or username</label>
                        <input
                            id="login-identifier"
                            autoComplete="username"
                            type="text"
                            required
                            placeholder="staff@workshop.com or username"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className={`w-full border rounded-lg h-12 px-3.5 text-base ${inputClass}`}
                        />
                    </div>

                    <div>
                        <label className={`block text-sm font-medium mb-1.5 ${labelClass}`} htmlFor="login-password">Password</label>
                        <input
                            id="login-password"
                            autoComplete="current-password"
                            type="password"
                            required
                            placeholder="••••••••"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className={`w-full border rounded-lg h-12 px-3.5 text-base ${inputClass}`}
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-brand-600 hover:bg-brand-500 text-white font-semibold h-12 px-4 rounded-lg text-base transition-colors mt-2 disabled:opacity-50 cursor-pointer"
                    >
                        {loading ? 'Signing in…' : 'Sign in'}
                    </button>
                </form>

                {PUBLIC_SIGNUP_ENABLED && (
                    <div className={`mt-6 text-center text-[13px] font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
                        Need a staff account?{' '}
                        <Link href="/signup" className="text-brand-600 dark:text-brand-300 hover:underline font-semibold">
                            Register here
                        </Link>
                    </div>
                )}
            </div>
        </main>
    )
}