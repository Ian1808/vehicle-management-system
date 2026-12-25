// The open vehicle is kept in the address (?vehicle=<id>) so a refresh returns
// to it. The id is only a pointer: a screen must look it up in the list it
// already loaded for the signed-in user, never fetch a vehicle straight from it.
const PARAM = 'vehicle'

export function vehicleIdFromUrl(): string | null {
    return new URLSearchParams(window.location.search).get(PARAM)
}

export function setVehicleInUrl(vehicleId: string | null) {
    const url = new URL(window.location.href)
    if (vehicleId) url.searchParams.set(PARAM, vehicleId)
    else url.searchParams.delete(PARAM)
    window.history.replaceState(null, '', url.pathname + url.search)
}

/** The vehicle named in the address, if this user's list has it. Drops an id that it does not have. */
export function vehicleFromUrl<T extends { id: string }>(vehicles: T[]): T | null {
    const id = vehicleIdFromUrl()
    if (!id) return null
    const vehicle = vehicles.find((v) => v.id === id) ?? null
    if (!vehicle) setVehicleInUrl(null)
    return vehicle
}
