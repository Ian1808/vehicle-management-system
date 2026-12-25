import { describe, expect, it } from 'vitest'
import { canViewFile, fileSrc, pathMatchesVehicle, photoWidth, storedFilePath, type FileViewer } from './fileAccess'

const viewer = (role: string, extra: Partial<FileViewer> = {}): FileViewer => ({
    role,
    companyId: 'c1',
    technicianType: null,
    suspended: false,
    ...extra,
})
const doc = { mediaType: 'document', vehicleCompanyId: 'c1', assignedToViewer: false }
const photo = { mediaType: 'photo_before', vehicleCompanyId: 'c1', assignedToViewer: false }

const stored = 'https://x.supabase.co/storage/v1/object/public/vehicle-files/v1/docs/grant%20a.pdf'

describe('stored file addresses', () => {
    it('routes stored files through the permission check', () => {
        expect(fileSrc(stored)).toBe(`/api/files?file=${encodeURIComponent(stored)}`)
        expect(storedFilePath(stored)).toBe('v1/docs/grant a.pdf')
    })
    it('asks for a small copy only in a listed width', () => {
        expect(fileSrc(stored, 320)).toBe(`/api/files?file=${encodeURIComponent(stored)}&w=320`)
        expect(photoWidth('320')).toBe(320)
        for (const bad of [null, '', '321', '99999', '320px']) expect(photoWidth(bad)).toBeNull()
    })
    it('leaves any other address alone', () => {
        expect(fileSrc('blob:http://localhost/1')).toBe('blob:http://localhost/1')
        expect(storedFilePath('{"score":99}')).toBeNull()
        expect(storedFilePath(stored.replace('%20', '%ZZ'))).toBeNull()
    })
    it('rejects paths that step out of their folder', () => {
        const base = stored.slice(0, stored.indexOf('v1/'))
        for (const bad of ['', 'v1/../v2/a.pdf', 'v1/%2e%2e/v2/a.pdf', 'v1/%252e%252e/v2/a.pdf', 'v1/%2F/a.pdf', 'v1/..%5Cv2/a.pdf']) {
            expect(storedFilePath(base + bad)).toBeNull()
        }
    })
    it("rejects a path inside another vehicle's folder", () => {
        const a = '11111111-1111-4111-8111-111111111111'
        const b = '22222222-2222-4222-8222-222222222222'
        expect(pathMatchesVehicle(`${a}/docs/x.pdf`, a)).toBe(true)
        expect(pathMatchesVehicle(`${b}/docs/x.pdf`, a)).toBe(false)
        expect(pathMatchesVehicle('samples/x.jpg', a)).toBe(true)
    })
})

describe('canViewFile', () => {
    it('lets admin open anything and company staff only their own company', () => {
        expect(canViewFile(viewer('admin', { companyId: null }), doc)).toBe(true)
        for (const role of ['manager', 'front_desk']) {
            expect(canViewFile(viewer(role), doc)).toBe(true)
            expect(canViewFile(viewer(role, { companyId: 'c2' }), doc)).toBe(false)
            expect(canViewFile(viewer(role, { companyId: null }), { ...doc, vehicleCompanyId: null })).toBe(false)
        }
    })
    it('gives in-house technicians photos but not documents', () => {
        expect(canViewFile(viewer('technician'), photo)).toBe(true)
        expect(canViewFile(viewer('technician'), doc)).toBe(false)
    })
    it('gives third-party technicians only work photos on assigned vehicles', () => {
        const ecu = viewer('technician', { technicianType: 'third_party' })
        const work = { ...photo, mediaType: 'photo_additional' }
        expect(canViewFile(ecu, { ...work, assignedToViewer: true })).toBe(true)
        expect(canViewFile(ecu, work)).toBe(false)
        expect(canViewFile(ecu, { ...doc, assignedToViewer: true })).toBe(false)
    })
    it('refuses suspended accounts and unknown roles', () => {
        expect(canViewFile(viewer('admin', { suspended: true }), doc)).toBe(false)
        expect(canViewFile(viewer('bidder'), photo)).toBe(false)
    })
})
