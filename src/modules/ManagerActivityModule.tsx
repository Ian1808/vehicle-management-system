"use client"

import { useEffect, useMemo, useState } from 'react'
import ActivityLog from '@/components/admin/ActivityLog'
import { useTheme } from '@/lib/theme'
import { createClient } from '@/utils/supabase/client'

type Person = { id: string; full_name: string; username: string }
type Company = { id: string; name: string }

/** A manager's view of the activity log. The database only returns their own company's entries and staff. */
export default function ManagerActivityModule() {
    const { isDark } = useTheme()
    const supabase = useMemo(() => createClient(), [])
    const [users, setUsers] = useState<Person[]>([])
    const [companies, setCompanies] = useState<Company[]>([])

    useEffect(() => {
        // Only used for names and the "Changed by" list; the log works without them.
        supabase
            .from('users')
            .select('id, full_name, username')
            .order('full_name')
            .then(({ data }) => setUsers(data ?? []))
        supabase
            .from('companies')
            .select('id, name')
            .then(({ data }) => setCompanies(data ?? []))
    }, [supabase])

    return (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
            <ActivityLog
                isDark={isDark}
                users={users}
                companies={companies}
                subtitle="Every change to your company’s vehicles, files, jobs, staff and settings. Entries cannot be edited or deleted."
            />
        </main>
    )
}
