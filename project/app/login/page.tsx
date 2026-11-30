import type { Metadata } from "next"
import { AuthLayout } from "@/components/auth/auth-layout"
import { LoginForm } from "@/components/auth/auth-forms"

export const metadata: Metadata = { title: "Sign in | AdaptIQ", description: "Sign in to your AdaptIQ learning space." }

export default function LoginPage() {
  return <AuthLayout><LoginForm /></AuthLayout>
}
