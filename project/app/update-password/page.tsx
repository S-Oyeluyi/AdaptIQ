import type { Metadata } from "next"
import { AuthLayout } from "@/components/auth/auth-layout"
import { UpdatePasswordForm } from "@/components/auth/auth-forms"

export const metadata: Metadata = {
  title: "Update your password | AdaptIQ",
  description: "Choose a new password for your AdaptIQ account.",
}

export default function UpdatePasswordPage() {
  return (
    <AuthLayout>
      <UpdatePasswordForm />
    </AuthLayout>
  )
}
