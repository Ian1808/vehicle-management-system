import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getSessionUser, unauthorizedResponse } from '@/lib/apiAuth'
import { VEHICLE_FILES_BUCKET, canViewFile, pathMatchesVehicle, storedFilePath } from '@/lib/fileAccess'

// Opens a vehicle photo or document from the private storage bucket.
// Checks the caller, then redirects to a signed link. The rules are in
// src/lib/fileAccess.ts. The file is a query parameter, not part of the address,
// because proxy.ts skips addresses that end in .jpg or .png.

const LINK_SECONDS = 300

const notFound = () => NextResponse.json({ message: 'File not found.' }, { status: 404 })

export async function GET(req: NextRequest) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    if (!url || !serviceKey) {
        return NextResponse.json({ message: 'SUPABASE_SERVICE_ROLE_KEY is not configured.' }, { status: 503 })
    }

    const file = req.nextUrl.searchParams.get('file') || ''
    const path = storedFilePath(file)
    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })

    // Photos load many at a time, so lookups run together wherever they can.
    // Nothing is returned until every check below has passed.
    const [user, mediaRes] = await Promise.all([
        getSessionUser(),
        // The same file can be recorded on more than one vehicle.
        path ? admin.from('vehicle_media').select('vehicle_id, media_type').eq('file_url', file).limit(50) : null,
    ])
    if (!user) return unauthorizedResponse()
    if (!path) return notFound()

    const records = (mediaRes?.data || []).filter((m) => pathMatchesVehicle(path, m.vehicle_id))
    // Same answer for "missing" and "not yours", so files cannot be probed.
    if (records.length === 0) return notFound()

    const vehicleIds = [...new Set(records.map((m) => m.vehicle_id))]
    const [profileRes, vehiclesRes, assignmentsRes, signed] = await Promise.all([
        admin.from('users').select('*').eq('id', user.id).maybeSingle(),
        admin.from('vehicles').select('*').in('id', vehicleIds),
        admin.from('vehicle_assignments').select('vehicle_id').eq('technician_id', user.id).in('vehicle_id', vehicleIds),
        admin.storage.from(VEHICLE_FILES_BUCKET).createSignedUrl(path, LINK_SECONDS),
    ])
    const profile = profileRes.data
    if (!profile) return notFound()

    const companyOf = new Map((vehiclesRes.data || []).map((v) => [v.id, v.company_id ?? null]))
    const assigned = new Set((assignmentsRes.data || []).map((a) => a.vehicle_id))
    const viewer = {
        role: profile.role,
        companyId: profile.company_id ?? null,
        technicianType: profile.technician_type ?? null,
        suspended: Boolean(profile.is_suspended),
    }
    const allowed = records.some((m) =>
        canViewFile(viewer, {
            mediaType: m.media_type,
            vehicleCompanyId: companyOf.get(m.vehicle_id) ?? null,
            assignedToViewer: assigned.has(m.vehicle_id),
        })
    )
    if (!allowed) return notFound()

    const { data, error } = signed
    if (error || !data?.signedUrl) {
        console.error('[files] could not sign', { message: error?.message })
        return notFound()
    }

    const res = NextResponse.redirect(data.signedUrl, 302)
    // Reused briefly by this browser only, and always for less time than the link lives.
    res.headers.set('Cache-Control', `private, max-age=${LINK_SECONDS - 60}`)
    return res
}
