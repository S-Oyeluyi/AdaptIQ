"use client"

import type { AssessmentEvaluation } from "@/lib/assessment-engine"
import {
  clearAssessmentAttempts,
  loadAssessmentAttempts,
} from "@/lib/assessment-storage"
import type { UserPreferences } from "@/lib/user-preferences"
import {
  clearUserPreferences,
  loadUserPreferences,
} from "@/lib/user-preferences-storage"
import { createClient } from "@/lib/supabase/client"

export interface ClientAuthUser {
  id: string
  email: string | null
}

export interface HydratedLearningState {
  user: ClientAuthUser
  attempts: AssessmentEvaluation[]
  preferences: UserPreferences
  migratedLocalData: boolean
}

export type ClientPersistenceResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string }

const MIGRATION_MARKER_PREFIX = "adaptiq:supabase-migrated:"

function getMigrationMarkerKey(userId: string): string {
  return `${MIGRATION_MARKER_PREFIX}${userId}`
}

function hasMigratedForUser(userId: string): boolean {
  if (typeof window === "undefined") return false
  try {
    return window.localStorage.getItem(getMigrationMarkerKey(userId)) === "1"
  } catch {
    return false
  }
}

function markMigratedForUser(userId: string): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(getMigrationMarkerKey(userId), "1")
  } catch {
    // Ignore storage quota errors for marker
  }
}

async function parseErrorMessage(
  response: Response,
  fallback: string,
): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown }
    if (typeof body?.error === "string" && body.error.trim().length > 0) {
      return body.error
    }
  } catch {
    // Ignore malformed JSON error payload
  }
  return fallback
}

/**
 * Loads the authenticated user's persisted state from Supabase, safely
 * migrating any un-migrated localStorage attempts/preferences on first login
 * without discarding local data if the server request fails.
 */
export async function hydrateAndMigrateUserLearningState(
  authenticatedUserId?: string,
): Promise<ClientPersistenceResult<HydratedLearningState>> {
  const localAttemptsResult = loadAssessmentAttempts()
  const localPrefsResult = loadUserPreferences()

  const localAttempts =
    localAttemptsResult.ok && localAttemptsResult.status === "loaded"
      ? localAttemptsResult.attempts
      : []

  const localPreferences =
    localPrefsResult.ok && localPrefsResult.status === "loaded"
      ? localPrefsResult.preferences
      : undefined

  const hasLocalPayload =
    localAttempts.length > 0 || localPreferences !== undefined

  const alreadyMigrated = authenticatedUserId
    ? hasMigratedForUser(authenticatedUserId)
    : false

  if (hasLocalPayload && !alreadyMigrated) {
    try {
      const response = await fetch("/api/learning/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "merge",
          attempts: localAttempts.length > 0 ? localAttempts : undefined,
          preferences: localPreferences,
        }),
      })

      if (!response.ok) {
        return {
          ok: false,
          message: await parseErrorMessage(
            response,
            "Unable to migrate your local learning data. Your local progress is still preserved.",
          ),
        }
      }

      const data = (await response.json()) as {
        user: ClientAuthUser
        attempts: AssessmentEvaluation[]
        preferences: UserPreferences
      }

      markMigratedForUser(data.user.id)
      clearAssessmentAttempts()
      clearUserPreferences()

      return {
        ok: true,
        data: {
          user: data.user,
          attempts: data.attempts,
          preferences: data.preferences,
          migratedLocalData: true,
        },
      }
    } catch {
      return {
        ok: false,
        message:
          "Network error while migrating your local learning data. Your local progress is still preserved.",
      }
    }
  }

  try {
    const response = await fetch("/api/learning/state", {
      method: "GET",
      cache: "no-store",
    })

    if (!response.ok) {
      return {
        ok: false,
        message: await parseErrorMessage(
          response,
          "Unable to load your saved learning data from the server.",
        ),
      }
    }

    const data = (await response.json()) as {
      user: ClientAuthUser
      attempts: AssessmentEvaluation[]
      preferences: UserPreferences
    }

    markMigratedForUser(data.user.id)

    return {
      ok: true,
      data: {
        user: data.user,
        attempts: data.attempts,
        preferences: data.preferences,
        migratedLocalData: false,
      },
    }
  } catch {
    return {
      ok: false,
      message: "Network error while loading your saved learning data.",
    }
  }
}

export async function persistAssessmentAttemptsToServer(
  attempts: readonly AssessmentEvaluation[],
): Promise<ClientPersistenceResult<AssessmentEvaluation[]>> {
  try {
    const response = await fetch("/api/learning/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "save", attempts }),
    })

    if (!response.ok) {
      return {
        ok: false,
        message: await parseErrorMessage(
          response,
          "Unable to save your assessment history.",
        ),
      }
    }

    const data = (await response.json()) as { attempts: AssessmentEvaluation[] }
    return { ok: true, data: data.attempts }
  } catch {
    return {
      ok: false,
      message: "Network error while saving your assessment history.",
    }
  }
}

export async function persistUserPreferencesToServer(
  preferences: UserPreferences,
): Promise<ClientPersistenceResult<UserPreferences>> {
  try {
    const response = await fetch("/api/learning/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(preferences),
    })

    if (!response.ok) {
      return {
        ok: false,
        message: await parseErrorMessage(
          response,
          "Unable to save your preferences.",
        ),
      }
    }

    const data = (await response.json()) as { preferences: UserPreferences }
    return { ok: true, data: data.preferences }
  } catch {
    return {
      ok: false,
      message: "Network error while saving your preferences.",
    }
  }
}

export async function clearAssessmentHistoryOnServer(): Promise<
  ClientPersistenceResult<true>
> {
  try {
    const response = await fetch("/api/learning/state", {
      method: "DELETE",
    })

    if (!response.ok) {
      return {
        ok: false,
        message: await parseErrorMessage(
          response,
          "Unable to clear your assessment history.",
        ),
      }
    }

    clearAssessmentAttempts()
    return { ok: true, data: true }
  } catch {
    return {
      ok: false,
      message: "Network error while clearing your assessment history.",
    }
  }
}

export async function signOutAuthenticatedUser(): Promise<void> {
  const supabase = createClient()
  await Promise.allSettled([
    supabase.auth.signOut(),
    fetch("/api/auth/logout", { method: "POST" }),
  ])
}
