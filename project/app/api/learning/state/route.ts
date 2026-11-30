import { NextResponse } from "next/server"
import { requireAuthenticatedContext } from "@/lib/supabase/auth"
import {
  clearUserAssessmentHistory,
  loadUserLearningState,
  RepositoryValidationError,
  saveOrMergeUserLearningState,
} from "@/lib/server/user-learning-repository"

export async function GET() {
  const auth = await requireAuthenticatedContext()
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 })
  }

  try {
    const state = await loadUserLearningState(auth.supabase, auth.user)
    return NextResponse.json(state)
  } catch (error) {
    console.error("[AdaptIQ] Failed to load user learning state", error)
    return NextResponse.json(
      { error: "Unable to load your saved learning data." },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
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

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 },
    )
  }

  const record = body as Record<string, unknown>
  const mode =
    record.mode === undefined
      ? "save"
      : record.mode === "save" || record.mode === "merge"
        ? record.mode
        : null

  if (!mode) {
    return NextResponse.json(
      { error: "Invalid persistence mode. Expected 'save' or 'merge'." },
      { status: 400 },
    )
  }

  try {
    const state = await saveOrMergeUserLearningState(auth.supabase, auth.user, {
      attempts: record.attempts,
      preferences: record.preferences,
      mode,
    })
    return NextResponse.json(state)
  } catch (error) {
    if (error instanceof RepositoryValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error("[AdaptIQ] Failed to save user learning state", error)
    return NextResponse.json(
      { error: "Unable to save your learning data." },
      { status: 500 },
    )
  }
}

export async function DELETE() {
  const auth = await requireAuthenticatedContext()
  if (!auth) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 })
  }

  try {
    await clearUserAssessmentHistory(auth.supabase, auth.user)
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("[AdaptIQ] Failed to clear assessment history", error)
    return NextResponse.json(
      { error: "Unable to clear your assessment history." },
      { status: 500 },
    )
  }
}
