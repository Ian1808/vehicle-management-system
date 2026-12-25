// Labelled photos outside the eight fixed angles come in two kinds: work in
// progress ("Repairing") and everything else ("Additional"). Both are stored as
// photo_additional, and the start of the category tells them apart. The database
// access rules are written per media type, so this needs no change to them.

export type ExtraPhotoGroup = 'repairing' | 'additional'

const PREFIX: Record<ExtraPhotoGroup, string> = { repairing: 'repairing_', additional: 'extra_' }
const DEFAULT_LABEL: Record<ExtraPhotoGroup, string> = { repairing: 'Repair work', additional: 'Additional detail' }

export const EXTRA_GROUP_LABELS: Record<ExtraPhotoGroup, string> = { repairing: 'Repairing', additional: 'Additional' }

type MediaLike = { media_type: string; category: string }

/** Which extra group a photo belongs to, or null for the fixed angles, documents and scan logs. */
export function extraPhotoGroup(item: MediaLike): ExtraPhotoGroup | null {
    if (item.media_type !== 'photo_additional') return null
    return item.category.startsWith(PREFIX.repairing) ? 'repairing' : 'additional'
}

/** Category to store for a new photo. The random ending keeps two photos with one label apart. */
export function extraPhotoCategory(group: ExtraPhotoGroup, label: string): string {
    const words = (label.trim() || DEFAULT_LABEL[group]).toLowerCase().replace(/[^a-z0-9]/g, '_')
    return `${PREFIX[group]}${words}_${crypto.randomUUID().slice(0, 8)}`
}

/** "repairing_new_bumper_1a2b3c4d" -> "New bumper" */
export function extraPhotoLabel(category: string): string {
    const words = category
        .replace(/^(extra|repairing)_/, '')
        .replace(/_[0-9a-f]{8}$/i, '')
        .replace(/_+/g, ' ')
        .trim()
    return words.charAt(0).toUpperCase() + words.slice(1)
}
