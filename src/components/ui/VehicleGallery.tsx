"use client"

import { useState } from 'react'
import Icon from '@/components/ui/Icon'
import PhotoArrow from '@/components/ui/PhotoArrow'
import type { PreviewItem } from '@/components/ui/PreviewModal'
import { fileSrc } from '@/lib/fileAccess'
import { EXTRA_GROUP_LABELS, extraPhotoGroup, extraPhotoLabel } from '@/lib/extraPhotos'
import { PHOTO_CATEGORIES } from '@/lib/photoCategories'
import { getPhotoStageRules } from '@/lib/photoStages'

type GalleryMedia = { id: string; media_type: string; category: string; file_url: string }

type VehicleGalleryProps = {
    media: GalleryMedia[]
    status: string
    plate: string
    /** Opens the full-size viewer on the chosen photo. */
    onOpen: (items: PreviewItem[], index: number) => void
}

const GROUPS = [
    { key: 'before', label: 'Before Repair', fixedAngles: true },
    { key: 'repairing', label: EXTRA_GROUP_LABELS.repairing, fixedAngles: false },
    { key: 'after', label: 'After Repair', fixedAngles: true },
    { key: 'additional', label: EXTRA_GROUP_LABELS.additional, fixedAngles: false },
] as const

type GroupKey = (typeof GROUPS)[number]['key']

/**
 * One large photo with every other angle beside it. Switching between Before and
 * After keeps the same angle, so the two can be compared.
 */
export default function VehicleGallery({ media, status, plate, onOpen }: VehicleGalleryProps) {
    const [pickedGroup, setPickedGroup] = useState<GroupKey | null>(null)
    const [pickedSlot, setPickedSlot] = useState<string | null>(null)

    const rules = getPhotoStageRules(status)
    const groups = GROUPS.filter((group) => rules[group.key] !== 'hidden').map((group) => {
        const photos = media.filter((m) => group.fixedAngles ? m.media_type === `photo_${group.key}` : extraPhotoGroup(m) === group.key)
        const slots =
            !group.fixedAngles
                ? photos.map((photo) => ({ key: photo.id, label: extraPhotoLabel(photo.category), url: photo.file_url as string | null }))
                : PHOTO_CATEGORIES.map((cat) => ({
                      key: cat.key,
                      label: cat.label,
                      url: photos.find((photo) => photo.category === cat.key)?.file_url ?? null,
                  }))
        return { ...group, slots, taken: slots.filter((slot) => slot.url) }
    })
    const active =
        groups.find((group) => group.key === pickedGroup) ??
        groups.find((group) => group.key === 'after' && group.taken.length > 0) ??
        groups.find((group) => group.taken.length > 0) ??
        groups[0]

    if (!active) {
        return (
            <div className="grid aspect-[4/3] place-items-center rounded-xl border border-dashed border-zinc-400 p-6 text-center text-[15px] text-zinc-600 dark:border-zinc-600 dark:text-zinc-400">
                Photos appear here once the vehicle is sent to the workshop.
            </div>
        )
    }

    const shown = active.slots.find((slot) => slot.key === pickedSlot) ?? active.taken[0] ?? active.slots[0]
    // The arrows skip angles that have no photo yet.
    const position = active.slots.findIndex((slot) => slot.key === shown?.key)
    const previous = active.slots.slice(0, Math.max(0, position)).findLast((slot) => slot.url)
    const next = active.slots.slice(position + 1).find((slot) => slot.url)
    const openShown = () =>
        onOpen(
            active.taken.map((slot) => ({ url: slot.url as string, title: `${plate} - ${slot.label} (${active.label})` })),
            Math.max(0, active.taken.findIndex((slot) => slot.key === shown?.key))
        )

    return (
        <div>
            <div className="mb-3 flex flex-wrap gap-2">
                {groups.map((group) => (
                    <button
                        key={group.key}
                        type="button"
                        aria-pressed={group.key === active.key}
                        onClick={() => setPickedGroup(group.key)}
                        className={`min-h-11 cursor-pointer rounded-lg border px-4 text-sm font-semibold ${
                            group.key === active.key
                                ? 'border-brand-600 bg-brand-600 text-white'
                                : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                        }`}
                    >
                        {group.label} {!group.fixedAngles ? group.taken.length : `${group.taken.length}/${group.slots.length}`}
                    </button>
                ))}
            </div>

            <div className="relative">
                {shown?.url ? (
                    <button
                        type="button"
                        onClick={openShown}
                        aria-label={`Open ${shown.label} full size`}
                        className="relative block aspect-[4/3] w-full cursor-zoom-in overflow-hidden rounded-xl bg-zinc-900"
                    >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img key={shown.url} src={fileSrc(shown.url, 1200)} alt={`${plate} - ${shown.label} (${active.label})`} className="h-full w-full object-contain" />
                        <span className="absolute bottom-3 left-3 rounded-md bg-black/75 px-2.5 py-1 text-sm font-semibold text-white">{shown.label}</span>
                    </button>
                ) : (
                    <div className="grid aspect-[4/3] place-items-center rounded-xl border border-dashed border-zinc-400 text-center text-[15px] text-zinc-600 dark:border-zinc-600 dark:text-zinc-400">
                        <span>
                            <Icon name="camera" className="mx-auto mb-2 h-8 w-8" />
                            {shown ? `${shown.label}: not taken yet` : `No ${active.label.toLowerCase()} photos`}
                        </span>
                    </div>
                )}
                {previous && <PhotoArrow direction="previous" onClick={() => setPickedSlot(previous.key)} />}
                {next && <PhotoArrow direction="next" onClick={() => setPickedSlot(next.key)} />}
            </div>

            {active.slots.length > 0 && (
                <ul className="mt-3 grid grid-cols-4 gap-2">
                    {active.slots.map((slot) => (
                        <li key={slot.key}>
                            <button
                                type="button"
                                aria-pressed={slot.key === shown?.key}
                                onClick={() => setPickedSlot(slot.key)}
                                className="block w-full cursor-pointer text-left"
                            >
                                <span
                                    className={`grid aspect-[4/3] place-items-center overflow-hidden rounded-lg ${
                                        slot.key === shown?.key ? 'ring-[3px] ring-brand-600 dark:ring-brand-400' : ''
                                    } ${slot.url ? 'bg-zinc-200 dark:bg-zinc-800' : 'border border-dashed border-zinc-400 text-zinc-500 dark:border-zinc-600'}`}
                                >
                                    {slot.url ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={fileSrc(slot.url, 320)} alt="" loading="lazy" className="h-full w-full object-cover" />
                                    ) : (
                                        <Icon name="camera" className="h-5 w-5" />
                                    )}
                                </span>
                                <span className="mt-1.5 block text-[13px] leading-tight text-zinc-700 dark:text-zinc-300">{slot.label}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
