// Tells the database who is behind a change the server makes for them.
//
// The service role hides the person, so the activity log (migrations/007_audit_log.sql)
// reads these headers instead. The database only believes them from the service role.

/** The login session inside a Supabase access token. Only for tokens that were already verified. */
export function sessionIdOf(accessToken: string | null | undefined): string | null {
    try {
        const payload = JSON.parse(Buffer.from(accessToken!.split('.')[1], 'base64url').toString('utf8'))
        return typeof payload.session_id === 'string' ? payload.session_id : null
    } catch {
        return null
    }
}

export function auditHeaders(userId: string, accessToken?: string | null): Record<string, string> {
    const sessionId = sessionIdOf(accessToken)
    return { 'x-audit-actor': userId, ...(sessionId ? { 'x-audit-session': sessionId } : {}) }
}

/** True while migration 007 has not been run yet, so the app keeps working without the log. */
export function isAuditLogMissing(error: { code?: string } | null): boolean {
    return error?.code === 'PGRST202' || error?.code === '42883'
}
