import type { Metadata } from "next"
import { AuthLayout } from "@/components/auth/auth-layout"
import { SupabaseUpdatePasswordForm } from "@/components/auth/supabase-auth-views"

export const metadata: Metadata = {
  title: "Update your password | AdaptIQ",
  description: "Choose a new password for your AdaptIQ account.",
}

export default function UpdatePasswordPage() {
  return (
    <AuthLayout>
      <SupabaseUpdatePasswordForm />
    </AuthLayout>
  )
}
