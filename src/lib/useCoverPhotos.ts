"use client"

import { useEffect, useState } from 'react'
import { createClient } from '@/utils/supabase/client'

// Keeps the request address short, and the answer (two rows per vehicle at most)
// well under the 1,000 rows Supabase returns at once.
const BATCH = 100

/** Front-view photo per vehicle id, for lists. Uses the After photo once there is one. */
export function useCoverPhotos(vehicleIds: string[]): Record<string, string> {
    const [covers, setCovers] = useState<Record<string, string>>({})
    const idKey = [...vehicleIds].sort().join(',')

    useEffect(() => {
        if (!idKey) return
        let current = true
        const ids = idKey.split(',')
        const batches = Array.from({ length: Math.ceil(ids.length / BATCH) }, (_, i) => ids.slice(i * BATCH, (i + 1) * BATCH))
        const supabase = createClient()

        Promise.all(
            batches.map((batch) =>
                supabase
                    .from('vehicle_media')
                    .select('vehicle_id, media_type, file_url')
                    .in('vehicle_id', batch)
                    .in('media_type', ['photo_before', 'photo_after'])
                    .eq('category', 'front')
            )
        ).then((results) => {
            if (!current) return
            const next: Record<string, string> = {}
            for (const { data } of results) {
                for (const row of data ?? []) {
                    if (row.media_type === 'photo_after' || !next[row.vehicle_id]) next[row.vehicle_id] = row.file_url
                }
            }
            setCovers(next)
        })
        return () => {
            current = false
        }
    }, [idKey])

    return covers
}
