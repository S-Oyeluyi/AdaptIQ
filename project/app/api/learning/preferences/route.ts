import { NextResponse } from "next/server"
import { requireAuthenticatedContext } from "@/lib/supabase/auth"
import {
  RepositoryValidationError,
  saveUserPreferencesForUser,
} from "@/lib/server/user-learning-repository"

async function handlePreferencesUpdate(request: Request) {
  const auth = await requireAuthenticatedContext()
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: "Request body must contain valid JSON." },
      { status: 400 },
    )
  }

  try {
    const preferences = await saveUserPreferencesForUser(
      auth.supabase,
      auth.user,
      body,
    )
    return NextResponse.json({ preferences })
  } catch (error) {
    if (error instanceof RepositoryValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error("[AdaptIQ] Failed to update user preferences", error)
    return NextResponse.json(
      { error: "Unable to save your preferences." },
      { status: 500 },
    )
  }
}

export async function PUT(request: Request) {
  return handlePreferencesUpdate(request)
}

export async function PATCH(request: Request) {
  return handlePreferencesUpdate(request)
}
