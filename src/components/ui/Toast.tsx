"use client"

import Icon from '@/components/ui/Icon'

type ToastProps = {
    message: string
    type: 'success' | 'error'
    isDark?: boolean
}

export default function Toast({ message, type, isDark = true }: ToastProps) {
    return (
        <div role="status" className="fixed top-4 right-4 left-4 sm:left-auto sm:max-w-md z-[100]">
            <div className={`px-5 py-3 rounded-xl text-[15px] font-medium shadow-lg flex items-center gap-3 border ${type === 'success'
                    ? isDark
                        ? 'bg-emerald-950 text-emerald-200 border-emerald-700/80'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : isDark
                        ? 'bg-rose-950 text-rose-200 border-rose-700/80'
                        : 'bg-rose-100 text-rose-800 border-rose-300'
                }`}>
                <Icon name={type === 'success' ? 'check' : 'alert'} />
                <span>{message}</span>
            </div>
        </div>
    )
}
