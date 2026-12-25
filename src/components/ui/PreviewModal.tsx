"use client"

import { useState, useEffect } from 'react'
import { fileSrc } from '@/lib/fileAccess'
import Icon from '@/components/ui/Icon'

export type PreviewItem = { url: string; title: string }
export type PreviewState = { items: PreviewItem[]; index: number } | null

type PreviewModalProps = {
    preview: PreviewState
    onClose: () => void
    onDownload: (url: string, title: string) => void
    onNavigate: (index: number) => void
    isDark: boolean
}

const ZOOM_LEVELS = [1, 1.5, 2, 3, 4]

export default function PreviewModal({ preview, onClose, onDownload, onNavigate, isDark }: PreviewModalProps) {
    const [zoomIdx, setZoomIdx] = useState(0)

    // Reset zoom whenever a different item is shown.
    useEffect(() => {
        // Resetting the viewport on item change is the purpose of this effect;
        // deriving it during render would reset the zoom mid-gesture instead.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setZoomIdx(0)
    }, [preview?.index])

    // Arrow keys move between photos and Escape closes, as in any photo viewer.
    useEffect(() => {
        if (!preview) return
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose()
            if (event.key === 'ArrowLeft' && preview.index > 0) onNavigate(preview.index - 1)
            if (event.key === 'ArrowRight' && preview.index < preview.items.length - 1) onNavigate(preview.index + 1)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [preview, onClose, onNavigate])

    if (!preview) return null

    const item = preview.items[preview.index]
    const count = preview.items.length
    const canPrev = count > 1 && preview.index > 0
    const canNext = count > 1 && preview.index < count - 1
    const zoom = ZOOM_LEVELS[zoomIdx]
    const isPdf = item.url.includes('.pdf')
    const src = fileSrc(item.url)

    return (
        <div className="fixed inset-0 bg-zinc-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 z-50">
            <div className={`border rounded-xl shadow-xl max-w-5xl w-full p-3 sm:p-5 flex flex-col max-h-[96vh] ${isDark ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'
                }`}>
                <div className={`flex justify-between items-center gap-3 pb-3 border-b ${isDark ? 'border-zinc-800 text-white' : 'border-zinc-200 text-zinc-900'}`}>
                    <div className="flex items-center gap-3 min-w-0">
                        <h3 className="text-base font-semibold truncate">{item.title}</h3>
                        {count > 1 && (
                            <span className={`shrink-0 text-xs font-semibold px-2.5 py-1 rounded-md border ${isDark ? 'bg-zinc-800 border-zinc-700 text-zinc-300' : 'bg-zinc-100 border-zinc-200 text-zinc-600'}`}>
                                {preview.index + 1} / {count}
                            </span>
                        )}
                    </div>
                    <button
                        onClick={onClose}
                        className={`shrink-0 rounded-full w-8 h-8 flex items-center justify-center font-semibold text-lg transition-colors cursor-pointer ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-600'
                            }`}
                    >
                        &times;
                    </button>
                </div>

                <div className={`flex-1 overflow-auto flex items-center justify-center rounded-xl my-3 border p-2 relative ${isDark ? 'bg-zinc-950 border-zinc-800/80' : 'bg-zinc-50 border-zinc-200'
                    }`}>
                    {canPrev && (
                        <button
                            onClick={() => onNavigate(preview.index - 1)}
                            title="Previous"
                            aria-label="Previous photo"
                            className={`absolute left-3 top-1/2 -translate-y-1/2 z-10 w-12 h-12 rounded-full flex items-center justify-center text-xl font-semibold transition-colors cursor-pointer ${isDark ? 'bg-zinc-800/95 hover:bg-zinc-700 text-white' : 'bg-white/95 hover:bg-zinc-100 text-zinc-800'
                                }`}
                        >
                            ‹
                        </button>
                    )}
                    {isPdf ? (
                        <iframe src={src} className="w-full h-[68vh] rounded-lg border-0" title={item.title} />
                    ) : zoom === 1 ? (
                        <img
                            src={src}
                            alt={item.title}
                            onClick={() => setZoomIdx(1)}
                            title="Click to zoom in"
                            className="max-h-[68vh] max-w-full w-auto object-contain rounded-lg cursor-zoom-in"
                        />
                    ) : (
                        <div className="w-full h-[68vh] overflow-auto rounded-lg bg-zinc-950/50">
                            <img
                                src={src}
                                alt={item.title}
                                onClick={() => setZoomIdx(0)}
                                title="Click to reset zoom"
                                style={{ width: `${zoom * 100}%`, maxWidth: 'none', height: 'auto' }}
                                className="rounded-lg cursor-zoom-out"
                            />
                        </div>
                    )}
                    {canNext && (
                        <button
                            onClick={() => onNavigate(preview.index + 1)}
                            title="Next"
                            aria-label="Next photo"
                            className={`absolute right-3 top-1/2 -translate-y-1/2 z-10 w-12 h-12 rounded-full flex items-center justify-center text-xl font-semibold transition-colors cursor-pointer ${isDark ? 'bg-zinc-800/95 hover:bg-zinc-700 text-white' : 'bg-white/95 hover:bg-zinc-100 text-zinc-800'
                                }`}
                        >
                            ›
                        </button>
                    )}
                </div>

                {!isPdf && (
                    <div className={`flex flex-wrap items-center justify-center gap-2 -mt-2 mb-1 ${isDark ? 'text-zinc-300' : 'text-zinc-600'}`}>
                        <button
                            onClick={() => setZoomIdx(Math.max(0, zoomIdx - 1))}
                            disabled={zoomIdx === 0}
                            title="Zoom out"
                            className={`w-8 h-8 rounded-full text-sm font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-white' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-800'
                                }`}
                        >
                            −
                        </button>
                        <span className={`text-xs font-semibold px-2 py-1 rounded-lg border ${isDark ? 'border-zinc-700 text-zinc-300' : 'border-zinc-200 text-zinc-600'}`}>
                            {Math.round(zoom * 100)}%
                        </span>
                        <button
                            onClick={() => setZoomIdx(Math.min(ZOOM_LEVELS.length - 1, zoomIdx + 1))}
                            disabled={zoomIdx === ZOOM_LEVELS.length - 1}
                            title="Zoom in"
                            className={`w-8 h-8 rounded-full text-sm font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-white' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-800'
                                }`}
                        >
                            +
                        </button>
                        {zoomIdx > 0 && (
                            <button
                                onClick={() => setZoomIdx(0)}
                                title="Reset to fit"
                                className={`px-3 h-8 rounded-full text-xs font-semibold transition-colors cursor-pointer ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-white' : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-800'
                                    }`}
                            >
                                ⟲ Fit
                            </button>
                        )}
                        <span className={`text-xs font-medium ml-1 ${isDark ? 'text-zinc-500' : 'text-zinc-500 dark:text-zinc-400'}`}>Click photo to toggle zoom · drag scroll to pan</span>
                    </div>
                )}

                <div className={`flex flex-wrap justify-end gap-3 pt-2 border-t ${isDark ? 'border-zinc-800/80' : 'border-zinc-200'}`}>
                    <button
                        onClick={() => onDownload(src, item.title)}
                        className="bg-brand-600 hover:bg-brand-500 text-white px-4 py-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                        <Icon name="save" /> Download
                    </button>
                    <button
                        onClick={onClose}
                        className={`px-4 py-2.5 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer ${isDark ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300' : 'bg-zinc-200 hover:bg-zinc-300 text-zinc-700'
                            }`}
                    >
                        Close
                    </button>
                </div>
            </div>
        </div>
    )
}
