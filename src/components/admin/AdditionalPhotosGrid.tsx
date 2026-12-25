"use client"

import PhotoThumb from '@/components/ui/PhotoThumb'
import Icon from '@/components/ui/Icon'

type MediaItem = {
    id: string
    category: string
    file_url: string
    media_type: string
    vehicle_id: string
}

type AdditionalPhotosGridProps = {
    isDark: boolean
    mediaItems: MediaItem[]
    vehiclePlate: string
    accent?: 'purple' | 'blue'
    onView: (url: string, title: string) => void
    onRemove?: (item: MediaItem) => void
    pendingRemovalIds?: string[]
}

function additionalLabel(category: string): string {
    return category.replace(/^extra_/, '').replace(/_[a-f0-9]{8}$/i, '').replace(/_/g, ' ')
}

export default function AdditionalPhotosGrid({ isDark, mediaItems, vehiclePlate, accent = 'purple', onView, onRemove, pendingRemovalIds }: AdditionalPhotosGridProps) {
    const additional = mediaItems.filter(m => m.media_type === 'photo_additional')
    const isBlue = accent === 'blue'
    const capturedColor = isBlue ? (isDark ? 'text-brand-300' : 'text-brand-600') : (isDark ? 'text-brand-300' : 'text-brand-600')

    return (
        <div className={`rounded-xl border p-6 sm:p-8 ${isDark ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-white border-zinc-200 text-zinc-900'}`}>
            <h3 className={`text-sm font-semibold mb-6 pb-4 border-b ${isDark ? 'border-zinc-800/50' : 'border-zinc-200'}`}>
                Additional Evidence Photos ({additional.length} Captured)
            </h3>
            {additional.length === 0 ? (
                <p className={`text-sm font-medium ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                    No additional photos uploaded by technician.
                </p>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {additional.map((item) => (
                        <div key={item.id} className={`border rounded-xl p-4 flex flex-col justify-between gap-3 ${isDark ? 'bg-zinc-900 border-zinc-800' : 'bg-zinc-50 border-zinc-200'}`}>
                            <div>
                                <p className="text-[13px] font-semibold mb-1">{additionalLabel(item.category)}</p>
                                <p className={`text-[13px] font-medium ${capturedColor}`}><Icon name="check" /> Captured</p>
                            </div>
                            <PhotoThumb
                                url={item.file_url}
                                alt={`${vehiclePlate} - ${additionalLabel(item.category)} (Additional)`}
                                onClick={() => onView(item.file_url, `${vehiclePlate} - ${additionalLabel(item.category)} (Additional)`)}
                                className="h-24"
                            />
                            {onRemove && (
                                <button
                                    type="button"
                                    onClick={() => onRemove(item)}
                                    className={`w-full py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${isDark ? 'bg-rose-950 hover:bg-rose-900 text-rose-300 border-rose-900' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'}`}
                                >
                                    {pendingRemovalIds?.includes(item.id) ? 'Staged to Remove' : 'Remove'}
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}
