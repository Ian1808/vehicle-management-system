import { createClient } from '@/utils/supabase/client'
import { berDetailsError, type BerDetails } from '@/lib/berDetails'

const supabase = createClient()

/** Null when nothing has been entered for this vehicle yet. */
export async function fetchBerDetails(vehicleId: string): Promise<BerDetails | null> {
    const { data, error } = await supabase
        .from('vehicle_ber_details')
        .select('*')
        .eq('vehicle_id', vehicleId)
        .maybeSingle()

    if (error) throw new Error(berDetailsError(error.message))
    return data
}

/** Changes only the given fields, so saving the claim never touches the inspection. */
export async function saveBerDetails(
    vehicleId: string,
    details: Partial<BerDetails>,
    userId: string | null
): Promise<BerDetails> {
    const { data, error } = await supabase
        .from('vehicle_ber_details')
        .upsert(
            { vehicle_id: vehicleId, ...details, updated_at: new Date().toISOString(), updated_by: userId },
            { onConflict: 'vehicle_id' }
        )
        .select('*')
        .single()

    if (error) throw new Error(berDetailsError(error.message))
    return data
}
