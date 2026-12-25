import { describe, expect, it } from 'vitest'
import { auditHeaders, isAuditLogMissing, sessionIdOf } from './auditActor'

const token = (payload: object) => `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`

describe('sessionIdOf', () => {
    it('reads the session from an access token', () => {
        expect(sessionIdOf(token({ session_id: 'abc', name: 'Zoë' }))).toBe('abc')
    })

    it('gives null for anything else', () => {
        for (const bad of [
            null,
            undefined,
            '',
            'not-a-token',
            'a.b.c',
            token({}),
            token({ session_id: 5 }),
        ]) {
            expect(sessionIdOf(bad)).toBeNull()
        }
    })
})

describe('auditHeaders', () => {
    it('names the person, and the session when it is known', () => {
        expect(auditHeaders('user-1', token({ session_id: 'abc' }))).toEqual({
            'x-audit-actor': 'user-1',
            'x-audit-session': 'abc',
        })
        expect(auditHeaders('user-1')).toEqual({ 'x-audit-actor': 'user-1' })
    })
})

describe('isAuditLogMissing', () => {
    it('is true only when the database does not have the log yet', () => {
        expect(isAuditLogMissing({ code: 'PGRST202' })).toBe(true)
        expect(isAuditLogMissing({ code: '42501' })).toBe(false)
        expect(isAuditLogMissing(null)).toBe(false)
    })
})
