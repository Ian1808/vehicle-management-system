import { redirect } from 'next/navigation'
import { PUBLIC_SIGNUP_ENABLED } from '@/lib/features'
import SignupForm from './SignupForm'

export default function SignupPage() {
    if (!PUBLIC_SIGNUP_ENABLED) redirect('/login')
    return <SignupForm />
}
