import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getSessionCaller, unauthorizedResponse } from '@/lib/apiAuth'
import { isAuditLogMissing, sessionIdOf } from '@/lib/auditActor'

// Admin impersonation ("Log in as this user").
//
// Flow:
//   1. The caller must be signed in AND be an in-house 'admin'.
//   2. The server (service-role client, bypasses RLS) mints a magic-link token
//      for the target user — no email is sent — and exchanges it for a session.
//   3. The session is tied to the admin in the activity log BEFORE the browser
//      receives it, so everything done with it also names the admin.
//   4. The client swaps this browser onto that session with setSession.
//   5. The admin's own session was backed up in localStorage before the swap,
//      so "Exit impersonation" restores it via setSession.
//
// The service-role key must NEVER reach the browser: it lives only in
// .env.local / Vercel env as SUPABASE_SERVICE_ROLE_KEY.
export async function POST(req: NextRequest) {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
    if (!serviceKey) {
        return NextResponse.json(
            { error: 'no_key', message: 'SUPABASE_SERVICE_ROLE_KEY is not configured in .env.local' },
            { status: 503 }
        )
    }

    let userId = ''
    try {
        const body = await req.json()
        userId = typeof body?.user_id === 'string' ? body.user_id.trim() : ''
    } catch {
        return NextResponse.json({ error: 'bad_request', message: 'Invalid JSON body' }, { status: 400 })
    }
    if (!userId) {
        return NextResponse.json({ error: 'bad_request', message: 'user_id is required' }, { status: 400 })
    }

    const caller = await getSessionCaller()
    if (!caller) return unauthorizedResponse()

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const admin = createClient(url, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
        global: { headers: caller.headers },
    })

    // Caller must be an in-house admin.
    const { data: callerProfile } = await admin
        .from('users')
        .select('role')
        .eq('id', caller.user.id)
        .maybeSingle()
    if (callerProfile?.role !== 'admin') {
        return NextResponse.json(
            { error: 'forbidden', message: 'Only administrators can impersonate users.' },
            { status: 403 }
        )
    }

    // Target user lookup.
    const { data: target } = await admin
        .from('users')
        .select('id, email, full_name, username, is_suspended')
        .eq('id', userId)
        .maybeSingle()
    if (!target) {
        return NextResponse.json({ error: 'not_found', message: 'User not found.' }, { status: 404 })
    }
    if (target.is_suspended) {
        return NextResponse.json(
            { error: 'forbidden', message: 'Suspended accounts cannot be impersonated.' },
            { status: 403 }
        )
    }
    if (!target.email) {
        return NextResponse.json(
            {
                error: 'bad_request',
                message: 'That account has no email — impersonation needs a valid email.',
            },
            { status: 400 }
        )
    }

    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
        type: 'magiclink',
        email: target.email,
    })
    if (linkError || !linkData?.properties?.hashed_token) {
        return NextResponse.json(
            { error: 'link_failed', message: linkError?.message || 'Could not generate impersonation link.' },
            { status: 500 }
        )
    }

    const signIn = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
        auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: verified, error: verifyError } = await signIn.auth.verifyOtp({
        type: 'magiclink',
        token_hash: linkData.properties.hashed_token,
    })
    const session = verified?.session
    if (verifyError || !session) {
        return NextResponse.json(
            { error: 'link_failed', message: verifyError?.message || 'Could not open that account.' },
            { status: 500 }
        )
    }

    const { error: auditError } = await admin.rpc('audit_server_action', {
        p_action: 'impersonate',
        p_target: target.id,
        p_session: sessionIdOf(session.access_token),
    })
    if (auditError && !isAuditLogMissing(auditError)) {
        console.error('[impersonate] activity log failed', { userId: target.id, message: auditError.message })
        await signIn.auth.signOut({ scope: 'local' })
        return NextResponse.json(
            {
                error: 'audit_failed',
                message: 'Could not record this in the activity log, so the account was not opened.',
            },
            { status: 500 }
        )
    }

    return NextResponse.json(
        { access_token: session.access_token, refresh_token: session.refresh_token },
        { headers: { 'Cache-Control': 'no-store' } }
    )
}
