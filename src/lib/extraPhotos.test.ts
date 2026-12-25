import { describe, expect, it } from 'vitest'
import { extraPhotoCategory, extraPhotoGroup, extraPhotoLabel } from './extraPhotos'

const extra = (category: string) => ({ media_type: 'photo_additional', category })

describe('extra photos', () => {
    it('keeps the group and label of a new photo', () => {
        const category = extraPhotoCategory('repairing', ' New bumper fitted ')
        expect(extraPhotoGroup(extra(category))).toBe('repairing')
        expect(extraPhotoLabel(category)).toBe('New bumper fitted')
        expect(extraPhotoGroup(extra(extraPhotoCategory('additional', 'Dent')))).toBe('additional')
    })
    it('falls back to a default label', () => {
        expect(extraPhotoLabel(extraPhotoCategory('repairing', '  '))).toBe('Repair work')
    })
    it('leaves photos saved before the split under Additional', () => {
        expect(extraPhotoGroup(extra('extra_scratched_bumper_abcdef12'))).toBe('additional')
        expect(extraPhotoGroup(extra('extra_repairing_door_abcdef12'))).toBe('additional')
        expect(extraPhotoGroup(extra('extra_3p_1a2b3c4d_wheel_1700000000'))).toBe('additional')
    })
    it('ignores fixed angles and documents', () => {
        expect(extraPhotoGroup({ media_type: 'photo_before', category: 'front' })).toBeNull()
        expect(extraPhotoGroup({ media_type: 'document', category: 'grant' })).toBeNull()
    })
})
