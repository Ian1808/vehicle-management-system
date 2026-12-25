"use client"

import { PHOTO_CATEGORIES } from '@/lib/photoCategories'
import PhotoThumb from '@/components/ui/PhotoThumb'

type MediaItem = {
    id: string
    category: string
    file_url: string
    media_type: string
    vehicle_id: string
}

type VehicleAuditGridProps = {
    isDark: boolean
    title: string
    mediaItems: MediaItem[]
    phase: 'before' | 'after'
    vehiclePlate: string
    onView: (url: string, title: string) => void
    onRemove?: (item: MediaItem) => void
    pendingRemovalIds?: string[]
}

export default function VehicleAuditGrid({ isDark, title, mediaItems, phase, vehiclePlate, onView, onRemove, pendingRemovalIds }: VehicleAuditGridProps) {
    const mediaType = phase === 'before' ? 'photo_before' : 'photo_after'
    const capturedTextColor = phase === 'before' ? 'text-emerald-700 dark:text-emerald-400' : 'text-brand-700 dark:text-brand-400'
    const missingTextColor = phase === 'before' ? 'text-rose-700 dark:text-rose-400' : 'text-zinc-500'
    const missingLabel = phase === 'before' ? 'Missing' : 'Pending / Not Yet Captured'

    return (
        <div className={`rounded-xl border p-6 sm:p-8 ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-white border-zinc-200 text-zinc-900'}`}>
            <h3 className={`text-sm font-semibold mb-6 pb-4 border-b ${isDark ? 'border-zinc-800/50' : 'border-zinc-200'}`}>
                {title}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {PHOTO_CATEGORIES.map((cat) => {
                    const uploaded = mediaItems.find(m => m.category === cat.key && m.media_type === mediaType)
                    return (
                        <div key={cat.key} className={`border rounded-xl p-4 flex flex-col justify-between ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-zinc-50 border-zinc-200'}`}>
                            <div>
                                <p className="text-[13px] font-semibold mb-1">{cat.label}</p>
                                <p className={`text-[13px] font-medium mb-4 ${uploaded ? capturedTextColor : missingTextColor}`}>
                                    {uploaded ? 'Captured' : missingLabel}
                                </p>
                            </div>
                            {uploaded && (
                                <>
                                    <PhotoThumb
                                        url={uploaded.file_url}
                                        alt={`${vehiclePlate} - ${cat.label} (${phase === 'before' ? 'Before Repair' : 'After Repair'})`}
                                        onClick={() => onView(uploaded.file_url, `${vehiclePlate} - ${cat.label} (${phase === 'before' ? 'Before Repair' : 'After Repair'})`)}
                                        className="h-24"
                                    />
                                    {onRemove && (
                                        <button
                                            type="button"
                                            onClick={() => onRemove(uploaded)}
                                            className={`mt-2 w-full py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                                        >
                                            {pendingRemovalIds?.includes(uploaded.id) ? 'Staged to Remove' : 'Remove'}
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
