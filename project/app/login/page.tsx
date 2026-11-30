import type { Metadata } from "next"
import { AuthLayout } from "@/components/auth/auth-layout"
import { SupabaseLoginForm } from "@/components/auth/supabase-auth-views"

export const metadata: Metadata = { title: "Sign in | AdaptIQ", description: "Sign in to your AdaptIQ learning space." }

export default function LoginPage() {
  return <AuthLayout><SupabaseLoginForm /></AuthLayout>
}
