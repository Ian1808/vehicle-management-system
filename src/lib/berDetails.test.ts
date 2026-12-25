import { describe, expect, it } from 'vitest'
import {
    berDetailsError,
    canEditClaim,
    canEditInspection,
    canEditScrapPapers,
    CLAIM_FIELDS,
    cleanDetails,
    detailsProblem,
    inspectionWarning,
} from './berDetails'

const TODAY = '2026-12-25'

describe('who can edit', () => {
    it('lets only front desk edit the claim, until the vehicle is Road Ready', () => {
        expect(canEditClaim('front_desk', 'intake')).toBe(true)
        expect(canEditClaim('front_desk', 'completed')).toBe(true)
        expect(canEditClaim('front_desk', 'road_ready')).toBe(false)
        for (const role of ['manager', 'admin', 'technician', '']) expect(canEditClaim(role, 'intake')).toBe(false)
    })

    it('opens the inspection for front desk only once the repair is completed', () => {
        expect(canEditInspection('front_desk', 'completed')).toBe(true)
        for (const status of ['intake', 'in_repair', 'pending_after_photos', 'road_ready', null]) {
            expect(canEditInspection('front_desk', status)).toBe(false)
        }
        expect(canEditInspection('manager', 'completed')).toBe(false)
    })

    it('opens the scrap papers for front desk only once the vehicle is Scrapped', () => {
        expect(canEditScrapPapers('front_desk', 'scrapped')).toBe(true)
        expect(canEditScrapPapers('front_desk', 'completed')).toBe(false)
        expect(canEditScrapPapers('manager', 'scrapped')).toBe(false)
        expect(canEditClaim('front_desk', 'scrapped')).toBe(false)
    })
})

describe('cleanDetails', () => {
    it('trims, turns blanks into null and drops fields of the other section', () => {
        const cleaned = cleanDetails(
            { claim_number: ' C-1 ', accident_date: '', inspection_result: 'passed' },
            CLAIM_FIELDS
        )
        expect(cleaned.claim_number).toBe('C-1')
        expect(cleaned.accident_date).toBeNull()
        expect(cleaned).not.toHaveProperty('inspection_result')
    })
})

describe('detailsProblem', () => {
    it('accepts empty and complete entries', () => {
        expect(detailsProblem({}, TODAY)).toBeNull()
        expect(detailsProblem({ inspection_date: TODAY, inspection_result: 'passed' }, TODAY)).toBeNull()
        expect(detailsProblem({ inspection_date: '2027-01-05' }, TODAY)).toBeNull()
    })

    it('rejects impossible dates and a result without a date', () => {
        expect(detailsProblem({ accident_date: '2026-12-26' }, TODAY)).toContain('accident date')
        expect(detailsProblem({ inspection_result: 'passed' }, TODAY)).toContain('inspection date')
        expect(detailsProblem({ inspection_date: '2027-01-05', inspection_result: 'passed' }, TODAY)).toContain('future')
        expect(detailsProblem({ transfer_date: TODAY }, TODAY)).toContain('new owner')
        expect(detailsProblem({ transfer_date: '2026-12-26', new_owner_name: 'A' }, TODAY)).toContain('future')
    })
})

describe('messages', () => {
    it('warns unless the inspection passed', () => {
        expect(inspectionWarning({ inspection_result: 'passed' })).toBeNull()
        expect(inspectionWarning({ inspection_result: 'failed' })).toContain('Failed')
        expect(inspectionWarning(null)).toContain('No inspection result')
    })

    it('explains a missing table and leaves other errors alone', () => {
        expect(
            berDetailsError("Could not find the table 'public.vehicle_ber_details' in the schema cache")
        ).toContain('005')
        expect(
            berDetailsError("Could not find the 'transfer_date' column of 'vehicle_ber_details' in the schema cache")
        ).toContain('006')
        expect(berDetailsError('new row violates row-level security policy for table "vehicle_ber_details"')).toContain(
            'row-level security'
        )
    })
})
