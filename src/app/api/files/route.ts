import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'
import { getSessionUser, unauthorizedResponse } from '@/lib/apiAuth'
import { VEHICLE_FILES_BUCKET, canViewFile, pathMatchesVehicle, photoWidth, storedFilePath } from '@/lib/fileAccess'

// Opens a vehicle photo or document from the private storage bucket.
// Checks the caller, then redirects to a signed link. The rules are in
// src/lib/fileAccess.ts. The file is a query parameter, not part of the address,
// because proxy.ts skips addresses that end in .jpg or .png.
//
// With ?w= the photo comes back as a small copy instead, so a page full of
// photos does not download every original.

const LINK_SECONDS = 300
const SMALL_COPY_SECONDS = 3600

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

    const width = photoWidth(req.nextUrl.searchParams.get('w'))
    if (width && records.every((m) => m.media_type.startsWith('photo_'))) {
        try {
            const original = await admin.storage.from(VEHICLE_FILES_BUCKET).download(path)
            if (original.error) throw original.error
            const small = await sharp(await original.data.arrayBuffer())
                .rotate()
                .resize({ width, withoutEnlargement: true })
                .webp({ quality: 75 })
                .toBuffer()
            return new NextResponse(new Uint8Array(small), {
                headers: {
                    'Content-Type': 'image/webp',
                    // Vary: a different sign-in on the same browser must not reuse this copy.
                    'Cache-Control': `private, max-age=${SMALL_COPY_SECONDS}`,
                    Vary: 'Cookie',
                },
            })
        } catch (err) {
            // The original still works, so fall through to it.
            console.error('[files] could not resize', { message: err instanceof Error ? err.message : 'unknown' })
        }
    }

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
