"use client"

type ConfirmModalProps = {
    title: string
    message: string
    confirmText?: string
    confirmVariant?: 'primary' | 'danger' | 'success'
    onConfirm: () => void
    onCancel: () => void
    isDark: boolean
}

export default function ConfirmModal({
    title,
    message,
    confirmText = 'Confirm',
    confirmVariant = 'primary',
    onConfirm,
    onCancel,
    isDark,
}: ConfirmModalProps) {
    return (
        <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-[60] animate-fadeIn">
            <div className={`border rounded-xl shadow-xl max-w-sm w-full p-6 ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-100 text-zinc-900'
                }`}>
                <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-zinc-900'}`}>{title}</h3>
                <p className={`text-[15px] mt-2 leading-relaxed ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>{message}</p>

                <div className="flex gap-3 mt-6">
                    <button
                        type="button"
                        onClick={onCancel}
                        className={`w-1/2 min-h-11 px-3 py-2 rounded-lg text-[15px] font-semibold transition-colors cursor-pointer border ${isDark ? 'text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border-zinc-700' : 'text-zinc-600 bg-zinc-100 hover:bg-zinc-200 border-zinc-200'
                            }`}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className={`w-1/2 min-h-11 px-3 py-2 rounded-lg text-[15px] font-semibold text-white transition-colors cursor-pointer ${confirmVariant === 'danger'
                                ? 'bg-rose-600 hover:bg-rose-500'
                                : confirmVariant === 'success'
                                    ? 'bg-brand-600 hover:bg-brand-500'
                                    : 'bg-brand-600 hover:bg-brand-500'
                            }`}
                    >
                        {confirmText}
                    </button>
                </div>
            </div>
        </div>
    )
}