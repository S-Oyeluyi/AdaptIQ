import type { Metadata } from "next"
import { AuthLayout } from "@/components/auth/auth-layout"
import { SupabaseSignupForm } from "@/components/auth/supabase-auth-views"

export const metadata: Metadata = {
  title: "Create your account | AdaptIQ",
  description: "Create an AdaptIQ account and start a more personal learning journey.",
}

export default function SignupPage() {
  return (
    <AuthLayout>
      <SupabaseSignupForm />
    </AuthLayout>
  )
}
