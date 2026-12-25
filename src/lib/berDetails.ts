// Claim, inspection and ownership transfer details of a BER (beyond economic repair) vehicle.
// Front desk fills them in; managers and admins read them. Pure functions, no I/O.

import { isReleased } from './vehicleRules'

export type ClaimDetails = {
    claim_number: string | null
    policy_number: string | null
    owner_name: string | null
    accident_date: string | null
    adjuster_name: string | null
    loss_type: string | null
}

export type InspectionDetails = {
    inspection_centre: string | null
    inspection_date: string | null
    inspection_result: string | null
}

export type TransferDetails = {
    insurer_papers_date: string | null
    transfer_date: string | null
    new_owner_name: string | null
}

export type BerDetails = ClaimDetails & InspectionDetails & TransferDetails
export type BerField = keyof BerDetails

export const CLAIM_FIELDS: (keyof ClaimDetails)[] = [
    'claim_number',
    'policy_number',
    'owner_name',
    'accident_date',
    'adjuster_name',
    'loss_type',
]

export const INSPECTION_FIELDS: (keyof InspectionDetails)[] = [
    'inspection_centre',
    'inspection_date',
    'inspection_result',
]

export const TRANSFER_FIELDS: (keyof TransferDetails)[] = ['insurer_papers_date', 'transfer_date', 'new_owner_name']

export const LOSS_TYPE_LABELS: Record<string, string> = {
    ber: 'BER (can be repaired)',
    atl: 'Total loss (scrap only)',
}

export const INSPECTION_RESULT_LABELS: Record<string, string> = {
    passed: 'Passed',
    failed: 'Failed',
}

/** The claim and the ownership transfer stay open until the vehicle is Road Ready or Scrapped. */
export function canEditClaim(role: string, status: string | null | undefined): boolean {
    return role === 'front_desk' && !isReleased(status)
}

/** The inspection happens after the repair, so it opens once the vehicle is Completed. */
export function canEditInspection(role: string, status: string | null | undefined): boolean {
    return role === 'front_desk' && status === 'completed'
}

/** The K1C form and certificate of destruction usually arrive after the vehicle is marked Scrapped. */
export function canEditScrapPapers(role: string, status: string | null | undefined): boolean {
    return role === 'front_desk' && status === 'scrapped'
}

/** Trims every value and turns blanks into null, because a date column rejects ''. */
export function cleanDetails(values: Partial<Record<BerField, string>>, fields: BerField[]): Partial<BerDetails> {
    return Object.fromEntries(fields.map((field) => [field, values[field]?.trim() || null]))
}

/** What is wrong with the entries, or null when they can be saved. Dates are YYYY-MM-DD. */
export function detailsProblem(details: Partial<BerDetails>, today: string): string | null {
    if (details.accident_date && details.accident_date > today) return 'The accident date cannot be in the future.'
    if (details.inspection_result && !details.inspection_date) return 'Enter the inspection date before the result.'
    if (details.inspection_result && details.inspection_date && details.inspection_date > today) {
        return 'An inspection with a future date cannot have a result yet.'
    }
    if (details.insurer_papers_date && details.insurer_papers_date > today) {
        return 'The date the insurer’s papers were received cannot be in the future.'
    }
    if (details.transfer_date && details.transfer_date > today) return 'The transfer date cannot be in the future.'
    if (details.transfer_date && !details.new_owner_name) return 'Enter the new owner before the transfer date.'
    return null
}

/** Shown before a vehicle is marked Road Ready. Null when it has passed. */
export function inspectionWarning(details: Partial<BerDetails> | null): string | null {
    if (details?.inspection_result === 'passed') return null
    if (details?.inspection_result === 'failed') return 'The recorded inspection result is Failed.'
    return 'No inspection result has been recorded.'
}

/** Explains the errors the database gives when migrations 005 or 006 have not been run. */
export function berDetailsError(message: string): string {
    if (TRANSFER_FIELDS.some((field) => message.includes(field)) && /schema cache|does not exist/i.test(message)) {
        return 'Ownership transfer is not set up in the database yet. Ask your administrator to run database update 006.'
    }
    return message.includes('vehicle_ber_details') && /schema cache|does not exist/i.test(message)
        ? 'These details are not set up in the database yet. Ask your administrator to run database update 005.'
        : message
}
