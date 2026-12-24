import { describe, expect, it } from 'vitest'
import { isReleased, pendingJobs, pendingJobsMessage, vehicleSaveError } from './vehicleRules'

describe('isReleased', () => {
    it('is true only for Road Ready vehicles', () => {
        expect(isReleased('road_ready')).toBe(true)
        for (const status of ['intake', 'in_repair', 'completed', '', null, undefined]) {
            expect(isReleased(status)).toBe(false)
        }
    })
})

describe('pendingJobs', () => {
    it('returns only unfinished jobs', () => {
        const jobs = [
            { id: 'a', status: 'assigned' },
            { id: 'b', status: 'completed' },
        ]
        expect(pendingJobs(jobs).map((j) => j.id)).toEqual(['a'])
        expect(pendingJobs([])).toEqual([])
    })

    it('words the message for one and for several', () => {
        expect(pendingJobsMessage(1)).toContain('1 third-party job is still pending')
        expect(pendingJobsMessage(2)).toContain('2 third-party jobs are still pending')
    })
})

describe('vehicleSaveError', () => {
    it('explains a missing bank column and leaves other errors alone', () => {
        const raw = "Could not find the 'bank_name' column of 'vehicles' in the schema cache"
        expect(vehicleSaveError(raw)).toContain('Bank field is not set up')
        expect(vehicleSaveError('duplicate key value')).toBe('duplicate key value')
    })
})
