// Turns activity log entries (public.audit_log, written by the database) into plain words.
// Pure functions, no I/O.

import { INSPECTION_RESULT_LABELS, LOSS_TYPE_LABELS } from './berDetails'
import { documentLabel } from './documentCategories'
import { extraPhotoGroup, extraPhotoLabel } from './extraPhotos'
import { timeoutLabel } from './idleTimeout'
import { PHOTO_CATEGORIES } from './photoCategories'
import { ROLE_OPTIONS } from './roles'
import { STATUS_LABELS } from './vehicleFilters'

export type ActivityChange = { old?: unknown; new?: unknown }

export type ActivityEntry = {
    id: number
    happened_at: string
    source: string
    actor_id: string | null
    actor_name: string | null
    actor_role: string | null
    impersonator_id: string | null
    impersonator_name: string | null
    action: string
    table_name: string
    record_id: string | null
    vehicle_id: string | null
    label: string | null
    changes: Record<string, ActivityChange>
}

export const ACTIVITY_AREAS: { value: string; label: string; tables: string[] }[] = [
    { value: 'vehicles', label: 'Vehicles', tables: ['vehicles', 'vehicle_ber_details'] },
    { value: 'files', label: 'Photos and documents', tables: ['vehicle_media', 'stored_files'] },
    { value: 'jobs', label: 'Third-party jobs', tables: ['vehicle_assignments'] },
    { value: 'staff', label: 'Staff accounts, sign-ins and sign-outs', tables: ['users'] },
    {
        value: 'settings',
        label: 'Companies, panels, banks and settings',
        tables: ['companies', 'banks', 'insurance_panels', 'app_settings'],
    },
]

const THINGS: Record<string, string> = {
    vehicles: 'vehicle',
    vehicle_ber_details: 'claim, inspection and transfer details',
    vehicle_assignments: 'third-party job',
    users: 'staff account',
    companies: 'company',
    banks: 'bank',
    insurance_panels: 'insurance panel',
    stored_files: 'stored file',
    app_settings: 'app settings',
}

const PHOTO_STAGES: Record<string, string> = {
    photo_before: 'before repair photo',
    photo_after: 'after repair photo',
}

const FIELD_LABELS: Record<string, string> = {
    plate_number: 'Plate',
    chassis_number: 'Chassis number',
    make_model_year: 'Model',
    is_deleted: 'In trash',
    is_suspended: 'Suspended',
    company_id: 'Company',
    technician_id: 'Technician',
    uploaded_by: 'Uploaded by',
    created_by: 'Added by',
    vehicle_id: 'Vehicle',
    file_url: 'File',
    media_type: 'Type',
    accepts_ber: 'Accepts BER',
    login_email: 'Login email',
    idle_timeout_minutes: 'Sign out after no activity',
    insurer_papers_date: 'Insurer’s papers received',
}

const ROLE_LABELS = Object.fromEntries(ROLE_OPTIONS.map((r) => [r.value as string, r.label]))

// Shown for a changed row, but only noise when a whole row was added or deleted.
const ROW_NOISE = ['id', 'vehicle_id', 'created_at', 'updated_at', 'updated_by']

/** The value of a column after the entry, or before it for a deletion. */
function valueOf(entry: ActivityEntry, field: string): unknown {
    const change = entry.changes[field]
    return change?.new ?? change?.old
}

function mediaName(entry: ActivityEntry): string {
    const type = String(valueOf(entry, 'media_type') ?? '')
    const category = String(valueOf(entry, 'category') ?? '')
    if (type === 'document') return `document: ${documentLabel(category)}`
    if (type === 'scan_log') return 'grant scan score'
    if (type === 'photo_additional') {
        const group = extraPhotoGroup({ media_type: type, category }) ?? 'additional'
        return `${group} photo: ${extraPhotoLabel(category)}`
    }
    const photo = PHOTO_CATEGORIES.find((c) => c.key === category)?.label
    return (PHOTO_STAGES[type] ?? 'photo or document') + (photo ? `: ${photo}` : '')
}

/** What happened, such as "Moved to Repairing". The plate or name is shown beside it. */
export function describeActivity(entry: ActivityEntry): string {
    const { action, table_name: table, changes } = entry
    const fields = Object.keys(changes)

    if (action === 'sign_in') return 'Signed in'
    if (action === 'sign_out') return 'Signed out'
    if (action === 'sign_out_idle') return 'Signed out after no activity'
    if (action === 'exit_login_as') return 'Left this account after “Log in as”'
    if (action === 'password') return 'Password changed'
    if (action === 'impersonate') return 'Opened this account with “Log in as”'
    if (action === 'remove_account') return 'Asked to remove staff account'

    if (action === 'update') {
        if (table === 'vehicles' && changes.is_deleted) {
            return changes.is_deleted.new ? 'Moved vehicle to trash' : 'Restored vehicle from trash'
        }
        if (table === 'vehicles' && fields.length === 1 && changes.status) {
            return `Moved to ${formatValue('status', changes.status.new)}`
        }
        if (table === 'users' && fields.length === 1 && changes.is_suspended) {
            return changes.is_suspended.new ? 'Suspended staff account' : 'Reactivated staff account'
        }
        if (table === 'vehicle_assignments' && changes.status?.new === 'completed') {
            return 'Completed third-party job'
        }
        if (table === 'stored_files') return 'Replaced stored file'
    }

    const verb = action === 'insert' ? 'Added' : action === 'delete' ? 'Deleted' : 'Changed'
    const thing = table === 'vehicle_media' ? mediaName(entry) : (THINGS[table] ?? table.replace(/_/g, ' '))
    return `${verb} ${thing}`
}

/** Who did it. A change made through "Log in as" names the admin first. */
export function describeActor(entry: ActivityEntry): { name: string; detail: string; unusual: boolean } {
    if (entry.actor_id) {
        const name = entry.actor_name ?? 'Deleted account'
        const role = ROLE_LABELS[entry.actor_role ?? ''] ?? ''
        if (entry.impersonator_id) {
            return {
                name: entry.impersonator_name ?? 'An admin',
                detail: `Logged in as ${name}`,
                unusual: false,
            }
        }
        return { name, detail: role, unusual: false }
    }
    switch (entry.source) {
        case 'supabase':
            return { name: 'Directly in Supabase', detail: 'Not through the app', unusual: true }
        case 'login_system':
            return { name: 'Sign-in service', detail: 'Automatic', unusual: false }
        case 'signed_out':
            return { name: 'Not signed in', detail: '', unusual: true }
        default:
            return { name: 'App server', detail: 'Person not given', unusual: true }
    }
}

export function fieldLabel(field: string): string {
    if (FIELD_LABELS[field]) return FIELD_LABELS[field]
    const words = field.replace(/_/g, ' ')
    return words.charAt(0).toUpperCase() + words.slice(1)
}

/** `names` maps staff and company ids to their names. */
export function formatValue(field: string, value: unknown, names: Record<string, string> = {}): string {
    if (field === 'idle_timeout_minutes') return timeoutLabel(typeof value === 'number' ? value : null)
    if (value === null || value === undefined || value === '') return 'empty'
    if (typeof value === 'boolean') return value ? 'Yes' : 'No'
    if (typeof value === 'object') return JSON.stringify(value)

    const text = String(value)
    if (names[text]) return names[text]
    if (field === 'status') return STATUS_LABELS[text] ?? text.replace(/_/g, ' ')
    if (field === 'role') return ROLE_LABELS[text] ?? text
    if (field === 'loss_type') return LOSS_TYPE_LABELS[text] ?? text
    if (field === 'inspection_result') return INSPECTION_RESULT_LABELS[text] ?? text
    if (field === 'file_url' && text.startsWith('http'))
        return decodeURIComponent(text.split('/').pop() || text)
    if (/^\d{4}-\d\d-\d\dT/.test(text) && !Number.isNaN(Date.parse(text)))
        return new Date(text).toLocaleString()
    return text
}

/** The fields worth listing under an entry. */
export function visibleChanges(entry: ActivityEntry): [string, ActivityChange][] {
    const all = Object.entries(entry.changes).sort(([a], [b]) => a.localeCompare(b))
    return entry.action === 'update' ? all : all.filter(([field]) => !ROW_NOISE.includes(field))
}

/** A search pattern that finds "BKE 8213" and "BKE8213" alike, or null for an empty search. */
export function searchPattern(query: string): string | null {
    const words = query
        .replace(/[%_\\]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
    const plate = words.join('').match(/^([a-z]+)(\d+[a-z]*)$/i)
    const parts = plate ? [plate[1], plate[2]] : words
    return parts.length ? `%${parts.join('%')}%` : null
}
