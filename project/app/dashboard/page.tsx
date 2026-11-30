
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import AdaptIQDashboard from "@/components/adaptiq-dashboard"
import { createClient } from "@/lib/supabase/server"

export const metadata: Metadata = {
  title: "AdaptIQ Dashboard — Learning Space",
  description:
    "Your personalised learning space with diagnostic assessments, Cognitive Fingerprint, and adaptive study recommendations.",
}

export default async function DashboardPage() {
  const supabase = await createClient()

  const { data } = await supabase.auth.getClaims()

  if (!data?.claims?.sub) {
    redirect("/login")
  }

  const initialUser = {
    id: data.claims.sub,
    email: typeof data.claims.email === "string" ? data.claims.email : null,
  }

  return <AdaptIQDashboard initialUser={initialUser} />
}
