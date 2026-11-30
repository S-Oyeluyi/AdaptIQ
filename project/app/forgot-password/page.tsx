import type { Metadata } from "next"
import { AuthLayout } from "@/components/auth/auth-layout"
import { SupabaseForgotPasswordForm } from "@/components/auth/supabase-auth-views"

export const metadata: Metadata = {
  title: "Reset your password | AdaptIQ",
  description: "Request a password reset link for your AdaptIQ account.",
}

export default function ForgotPasswordPage() {
  return (
    <AuthLayout>
      <SupabaseForgotPasswordForm />
    </AuthLayout>
  )
}
