import "server-only"

import { createClient } from "./server"

export interface AuthenticatedUser {
  id: string
  email: string | null
}

/**
 * Verifies the current Supabase JWT via `getClaims()` on the server
 * and returns the authenticated user's ID and email, or null if unauthenticated.
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()

  if (error || !data?.claims?.sub || typeof data.claims.sub !== "string") {
    return null
  }

  return {
    id: data.claims.sub,
    email: typeof data.claims.email === "string" ? data.claims.email : null,
  }
}

/**
 * Returns the authenticated user and server Supabase client for API routes,
 * or null if the request is not authenticated.
 */
export async function requireAuthenticatedContext() {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()

  if (error || !data?.claims?.sub || typeof data.claims.sub !== "string") {
    return null
  }

  return {
    supabase,
    user: {
      id: data.claims.sub,
      email: typeof data.claims.email === "string" ? data.claims.email : null,
    } satisfies AuthenticatedUser,
  }
}
