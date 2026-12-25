import { describe, expect, it } from 'vitest'
import { idleState, timeoutLabel } from './idleTimeout'

const at = (minutes: number) => minutes * 60_000

describe('idleState', () => {
    it('warns in the last minute, then expires', () => {
        expect(idleState(0, 15, at(13))).toEqual({ kind: 'active' })
        expect(idleState(0, 15, at(14))).toEqual({ kind: 'warning', secondsLeft: 60 })
        expect(idleState(0, 15, at(15) - 1)).toEqual({ kind: 'warning', secondsLeft: 1 })
        expect(idleState(0, 15, at(15))).toEqual({ kind: 'expired' })
        expect(idleState(0, 15, at(600))).toEqual({ kind: 'expired' })
    })

    it('never expires when the timer is off', () => {
        expect(idleState(0, null, at(9999))).toEqual({ kind: 'active' })
    })
})

describe('timeoutLabel', () => {
    it('reads as plain words', () => {
        expect([null, 15, 60, 90, 480].map(timeoutLabel)).toEqual([
            'Never',
            '15 minutes',
            '1 hour',
            '90 minutes',
            '8 hours',
        ])
    })
})
