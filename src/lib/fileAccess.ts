// Vehicle photos and documents live in a private storage bucket. Pages never
// link to storage directly: they use /api/files, which checks who is asking and
// then hands out a link that expires after a few minutes.

export const VEHICLE_FILES_BUCKET = 'vehicle-files'

const PUBLIC_MARKER = `/storage/v1/object/public/${VEHICLE_FILES_BUCKET}/`

/** True for empty, "." and ".." parts (also when encoded), which could step into another folder. */
function hasUnsafeSegment(path: string): boolean {
    return (
        path.includes('\\') ||
        path.split('/').some((part) => ['', '.', '..'].includes(part.replace(/%2e/gi, '.')))
    )
}

/** Storage path inside the bucket, or null when the address is not one of our stored files. */
export function storedFilePath(url: string): string | null {
    const at = url.indexOf(PUBLIC_MARKER)
    if (at === -1) return null
    try {
        const path = decodeURIComponent(url.slice(at + PUBLIC_MARKER.length).split('?')[0])
        return hasUnsafeSegment(path) ? null : path
    } catch {
        return null
    }
}

/** Widths a photo can be asked for in. A fixed list, so nobody can request endless variants. */
export const PHOTO_WIDTHS = [320, 1200] as const
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number]

/** The requested width, or null to serve the original file. */
export function photoWidth(value: string | null): PhotoWidth | null {
    return PHOTO_WIDTHS.find((width) => String(width) === value) ?? null
}

/**
 * Address to show a stored file from. Pass a width to get a smaller copy of a photo. vehicle_media.file_url keeps its original
 * form: it identifies the file here, and the delete code reads the path from it.
 */
export function fileSrc(url: string, width?: PhotoWidth): string {
    if (!storedFilePath(url)) return url
    return `/api/files?file=${encodeURIComponent(url)}${width ? `&w=${width}` : ''}`
}

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** False when the path sits in another vehicle's folder than the record claims. */
export function pathMatchesVehicle(path: string, vehicleId: string): boolean {
    const first = path.split('/')[0]
    return !UUID_RE.test(first) || first.toLowerCase() === vehicleId.toLowerCase()
}

export interface FileViewer {
    role: string
    companyId: string | null
    technicianType: string | null
    suspended: boolean
}

/**
 * Who may open a file. Mirrors what each role's screens show:
 *   admin                  everything
 *   manager, front desk    everything on their own company's vehicles
 *   in-house technician    photos, not documents, on their own company's vehicles
 *   third-party technician work photos on vehicles assigned to them
 */
export function canViewFile(
    viewer: FileViewer,
    file: { mediaType: string; vehicleCompanyId: string | null; assignedToViewer: boolean }
): boolean {
    if (viewer.suspended) return false
    if (viewer.role === 'admin') return true
    if (viewer.role === 'technician' && viewer.technicianType === 'third_party') {
        return file.assignedToViewer && file.mediaType === 'photo_additional'
    }
    if (!viewer.companyId || viewer.companyId !== file.vehicleCompanyId) return false
    if (viewer.role === 'manager' || viewer.role === 'front_desk') return true
    return viewer.role === 'technician' && file.mediaType.startsWith('photo_')
}
