import { describe, expect, it } from 'vitest'
import {
    describeActivity,
    describeActor,
    fieldLabel,
    formatValue,
    searchPattern,
    visibleChanges,
    type ActivityEntry,
} from './activityLog'

const entry = (over: Partial<ActivityEntry>): ActivityEntry => ({
    id: 1,
    happened_at: '2026-12-25T06:00:00Z',
    source: 'app',
    actor_id: 'u1',
    actor_name: 'Aina',
    actor_role: 'front_desk',
    impersonator_id: null,
    impersonator_name: null,
    action: 'update',
    table_name: 'vehicles',
    record_id: 'v1',
    vehicle_id: 'v1',
    label: 'BKE8213',
    changes: {},
    ...over,
})

describe('describeActivity', () => {
    it('names vehicle changes', () => {
        const status = { old: 'intake', new: 'in_repair' }
        expect(describeActivity(entry({ changes: { status } }))).toBe('Moved to Repairing')
        expect(describeActivity(entry({ changes: { status, repair_cost: { old: 0, new: 5 } } }))).toBe(
            'Changed vehicle'
        )
        expect(describeActivity(entry({ changes: { is_deleted: { old: false, new: true } } }))).toBe(
            'Moved vehicle to trash'
        )
        expect(describeActivity(entry({ action: 'delete' }))).toBe('Deleted vehicle')
    })

    it('names the photo or document, including deleted ones', () => {
        const media = (action: string, side: 'old' | 'new', type: string, category: string) =>
            describeActivity(
                entry({
                    action,
                    table_name: 'vehicle_media',
                    changes: { media_type: { [side]: type }, category: { [side]: category } },
                })
            )
        expect(media('insert', 'new', 'photo_before', 'front')).toBe('Added before repair photo: Front View')
        expect(media('insert', 'new', 'photo_additional', 'repairing_new_bumper_1a2b3c4d')).toBe(
            'Added repairing photo: New bumper'
        )
        expect(media('delete', 'old', 'document', 'grant')).toBe('Deleted document: Vehicle Grant (VOC)')
    })

    it('names account events', () => {
        expect(describeActivity(entry({ table_name: 'users', action: 'sign_in' }))).toBe('Signed in')
        expect(
            describeActivity(
                entry({ table_name: 'users', changes: { is_suspended: { old: false, new: true } } })
            )
        ).toBe('Suspended staff account')
    })
})

describe('describeActor', () => {
    it('names the person and their role', () => {
        expect(describeActor(entry({}))).toEqual({ name: 'Aina', detail: 'Front Desk', unusual: false })
    })

    it('names the admin behind "Log in as"', () => {
        expect(describeActor(entry({ impersonator_id: 'a1', impersonator_name: 'Ian' }))).toEqual({
            name: 'Ian',
            detail: 'Logged in as Aina',
            unusual: false,
        })
    })

    it('flags changes made outside the app', () => {
        expect(describeActor(entry({ actor_id: null, source: 'supabase' })).unusual).toBe(true)
        expect(describeActor(entry({ actor_id: null, source: 'login_system' })).unusual).toBe(false)
    })
})

describe('values', () => {
    it('reads as plain words', () => {
        expect(formatValue('status', 'pending_before_photos')).toBe('Before Repair')
        expect(formatValue('company_id', 'c1', { c1: 'Workshop 2' })).toBe('Workshop 2')
        expect(formatValue('is_deleted', false)).toBe('No')
        expect(formatValue('idle_timeout_minutes', null)).toBe('Never')
        expect(formatValue('idle_timeout_minutes', 30)).toBe('30 minutes')
        expect(formatValue('notes', null)).toBe('empty')
        expect(formatValue('repair_cost', 0)).toBe('0')
        expect(fieldLabel('repair_cost')).toBe('Repair cost')
    })

    it('hides ids on added rows but keeps every changed field', () => {
        const changes = { id: { new: 'x' }, plate_number: { new: 'A1' } }
        expect(visibleChanges(entry({ action: 'insert', changes })).map(([f]) => f)).toEqual(['plate_number'])
        expect(visibleChanges(entry({ changes })).map(([f]) => f)).toEqual(['id', 'plate_number'])
    })
})

describe('searchPattern', () => {
    it('ignores the space in a plate and strips wildcards', () => {
        expect(searchPattern('bke 8213')).toBe('%bke%8213%')
        expect(searchPattern('BKE8213')).toBe('%BKE%8213%')
        expect(searchPattern('Siti Aminah')).toBe('%Siti%Aminah%')
        expect(searchPattern(' %_ ')).toBeNull()
    })
})
