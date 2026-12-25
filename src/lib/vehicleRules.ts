// Rules shared by every screen that shows a vehicle. Pure functions, no I/O.

/** A Road Ready or Scrapped vehicle is finished, so it is view-only. Only an admin can reopen it, by changing its status. */
export function isReleased(status: string | null | undefined): boolean {
    return status === 'road_ready' || status === 'scrapped'
}

export function viewOnlyMessage(status: string | null | undefined): string {
    return `This vehicle is ${status === 'scrapped' ? 'Scrapped' : 'Road Ready'} and can only be viewed.`
}

/** Front desk enters the repair cost once the repair is done, until the vehicle is closed. */
export function frontDeskCanEditRepairCost(status: string | null | undefined): boolean {
    return status === 'completed'
}

/** Third-party jobs that still have to be finished or removed before the vehicle is closed. */
export function pendingJobs<T extends { status: string }>(assignments: T[]): T[] {
    return assignments.filter((a) => a.status !== 'completed')
}

export function pendingJobsMessage(count: number, target = 'Road Ready'): string {
    return `${count} third-party job${count === 1 ? ' is' : 's are'} still pending. Finish or remove ${count === 1 ? 'it' : 'them'} in the Workshop tab before marking this vehicle ${target}.`
}

/**
 * Turns the database's "unknown column" error into something staff can act on
 * when migrations/001_vehicle_bank_name.sql has not been run yet.
 */
export function vehicleSaveError(message: string): string {
    return message.includes('bank_name')
        ? 'The Bank field is not set up in the database yet, so nothing was saved. Leave Bank unchanged, or ask your administrator to run the bank database update.'
        : message
}

/** Explains a refused Scrapped status when migrations/006_transfer_and_scrapped.sql has not been run yet. */
export function statusSaveError(message: string): string {
    return /check constraint|invalid input value for enum/i.test(message)
        ? 'The database does not accept this status yet. Ask your administrator to run database update 006.'
        : message
}
