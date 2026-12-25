"use client"

import Icon from '@/components/ui/Icon'
import PhotoThumb from '@/components/ui/PhotoThumb'

type PhotoEvidenceCellProps = {
    label: string
    phase: 'before' | 'after'
    isCaptured: boolean
    photoUrl?: string
    readonly?: boolean
    onView: () => void
    onRemove: () => void
    onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void
    inputId: string
}

const ICON_BUTTON =
    'grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100 focus-within:outline-2 focus-within:outline-brand-500 dark:text-zinc-400 dark:hover:bg-zinc-800'

/**
 * One angle in the photo checklist: what to shoot, whether it is done, and one
 * obvious button. Taking the photo is the main action; picking an existing file
 * is the quieter icon beside it. Inputs stay in the tab order (sr-only, not hidden).
 */
export default function PhotoEvidenceCell({ label, phase, isCaptured, photoUrl, readonly = false, onView, onRemove, onFileChange, inputId }: PhotoEvidenceCellProps) {
    const spoken = `${label} (${phase} repair)`

    return (
        <li className="flex items-center gap-3.5 border-b border-zinc-200 py-3 last:border-0 dark:border-zinc-800">
            <div className="w-32 shrink-0">
                {isCaptured && photoUrl ? (
                    <PhotoThumb url={photoUrl} alt={`${spoken} photo`} onClick={onView} className="h-24" />
                ) : (
                    <div className="grid h-24 place-items-center rounded-lg border border-dashed border-zinc-400 text-zinc-500 dark:border-zinc-600 dark:text-zinc-400">
                        <Icon name="camera" className="h-5 w-5" />
                    </div>
                )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
                <p className={`text-base leading-snug ${isCaptured ? 'font-medium' : 'font-semibold'}`}>{label}</p>
                {isCaptured ? (
                    <p className="text-sm text-emerald-700 dark:text-emerald-400"><Icon name="check" /> Taken</p>
                ) : (
                    readonly && <p className="text-sm text-zinc-500 dark:text-zinc-400">Not taken</p>
                )}
            </div>
            {!readonly && (
                <div className="flex shrink-0 flex-row-reverse items-center justify-end sm:flex-row">
                    <label className={ICON_BUTTON} title={isCaptured ? 'Replace with a file' : 'Upload a file'}>
                        <Icon name="upload" className="h-5 w-5" />
                        <input id={inputId} type="file" accept="image/*" aria-label={`Upload ${spoken}`} className="sr-only" onChange={onFileChange} />
                    </label>
                    {isCaptured && (
                        <button type="button" onClick={onRemove} aria-label={`Remove ${spoken}`} title="Remove" className={ICON_BUTTON}>
                            <Icon name="trash" className="h-5 w-5" />
                        </button>
                    )}
                    <label
                        className={`mr-1 grid min-h-11 sm:ml-1 sm:mr-0 cursor-pointer place-items-center rounded-lg px-4 text-[15px] font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-500 ${
                            isCaptured
                                ? 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                                : 'bg-brand-100 text-brand-700 hover:bg-brand-200 dark:bg-brand-900 dark:text-brand-100 dark:hover:bg-brand-800'
                        }`}
                    >
                        {isCaptured ? 'Retake' : 'Take'}
                        <input
                            id={`${inputId}-cam`}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            aria-label={`${isCaptured ? 'Retake' : 'Take'} ${spoken}`}
                            className="sr-only"
                            onChange={onFileChange}
                        />
                    </label>
                </div>
            )}
            </div>
        </li>
    )
}
