// Documents kept for each vehicle (vehicle_media rows with media_type 'document').

/** Collected when the vehicle arrives. */
export const INTAKE_DOCUMENTS = ['grant', 'insurance', 'ber'] as const

/** Uploaded after the repair. The key stays 'jpj' so certificates already stored keep showing. */
export const INSPECTION_CERTIFICATE = 'jpj'

const LABELS: Record<string, string> = {
    grant: 'Vehicle Grant (VOC)',
    insurance: 'Insurance',
    ber: 'BER Form',
    [INSPECTION_CERTIFICATE]: 'Inspection Certificate',
}

export function documentLabel(category: string): string {
    return LABELS[category] ?? category
}

export function countIntakeDocuments(media: { media_type: string; category: string }[]): number {
    return INTAKE_DOCUMENTS.filter((key) => media.some((m) => m.media_type === 'document' && m.category === key)).length
}
