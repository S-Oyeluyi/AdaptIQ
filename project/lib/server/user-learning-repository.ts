import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"
import type { QuestionResponse } from "@/lib/assessment-data"
import type {
  AssessmentEvaluation,
  TopicAssessmentResult,
} from "@/lib/assessment-engine"
import { validateAttempts } from "@/lib/assessment-storage"
import { computeCognitiveFingerprint } from "@/lib/cognitive-fingerprint"
import {
  DEFAULT_THRESHOLDS,
  generateStudyPlan,
  type DailyGoalMinutes,
} from "@/lib/adaptive-study-plan"
import {
  DEFAULT_USER_PREFERENCES,
  validateUserPreferences,
  type UserPreferences,
} from "@/lib/user-preferences"
import type { AuthenticatedUser } from "@/lib/supabase/auth"

interface AttemptRow {
  id: string
  user_id: string
  client_attempt_id: string
  assessment_id: string
  assessment_title: string
  completed_at: string
  duration_seconds: number
  total_questions: number
  answered_questions: number
  correct_count: number
  overall_score: number
  earned_weighted_score: number
  maximum_weighted_score: number
  topic_breakdown: Record<string, TopicAssessmentResult>
}

interface ResponseRow {
  attempt_id: string
  question_id: string
  topic_id: string
  selected_option_index: number | null
  is_correct: boolean
  earned_score: number
  max_score: number
}

interface PreferencesRow {
  user_id: string
  display_name: string
  daily_study_goal_minutes: number
  study_reminders_enabled: boolean
  progress_notifications_enabled: boolean
}

export interface UserLearningState {
  user: AuthenticatedUser
  attempts: AssessmentEvaluation[]
  preferences: UserPreferences
}

export class RepositoryValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "RepositoryValidationError"
  }
}

function mapPreferencesRow(row: PreferencesRow | null): UserPreferences {
  if (!row) {
    return { ...DEFAULT_USER_PREFERENCES }
  }

  const candidate = {
    displayName: row.display_name,
    dailyStudyGoalMinutes: row.daily_study_goal_minutes,
    studyRemindersEnabled: row.study_reminders_enabled,
    progressNotificationsEnabled: row.progress_notifications_enabled,
  }

  const validation = validateUserPreferences(candidate)
  return validation.valid ? validation.preferences : { ...DEFAULT_USER_PREFERENCES }
}

function mapAttemptRowsToEvaluations(
  attemptRows: AttemptRow[],
  responseRows: ResponseRow[],
): AssessmentEvaluation[] {
  const responsesByAttemptId = new Map<string, QuestionResponse[]>()

  for (const row of responseRows) {
    const list = responsesByAttemptId.get(row.attempt_id) ?? []
    list.push({
      questionId: row.question_id,
      topicId: row.topic_id,
      selectedOptionIndex: row.selected_option_index,
      isCorrect: row.is_correct,
      earnedScore: row.earned_score,
      maxScore: row.max_score,
    })
    responsesByAttemptId.set(row.attempt_id, list)
  }

  return attemptRows.map((row) => ({
    id: row.client_attempt_id,
    assessmentId: row.assessment_id,
    assessmentTitle: row.assessment_title,
    completedAt: row.completed_at,
    durationSeconds: row.duration_seconds,
    totalQuestions: row.total_questions,
    answeredQuestions: row.answered_questions,
    correctCount: row.correct_count,
    overallScore: row.overall_score,
    earnedWeightedScore: row.earned_weighted_score,
    maximumWeightedScore: row.maximum_weighted_score,
    responses: responsesByAttemptId.get(row.id) ?? [],
    topicBreakdown: row.topic_breakdown ?? {},
  }))
}

function arePreferencesDefault(preferences: UserPreferences): boolean {
  return (
    preferences.displayName === DEFAULT_USER_PREFERENCES.displayName &&
    preferences.dailyStudyGoalMinutes === DEFAULT_USER_PREFERENCES.dailyStudyGoalMinutes &&
    preferences.studyRemindersEnabled === DEFAULT_USER_PREFERENCES.studyRemindersEnabled &&
    preferences.progressNotificationsEnabled ===
      DEFAULT_USER_PREFERENCES.progressNotificationsEnabled
  )
}

export async function syncDerivedAnalytics(
  supabase: SupabaseClient,
  userId: string,
  attempts: readonly AssessmentEvaluation[],
  dailyGoalMinutes: DailyGoalMinutes,
): Promise<void> {
  const fingerprint = computeCognitiveFingerprint(attempts)
  const studyPlan = generateStudyPlan(
    fingerprint,
    DEFAULT_THRESHOLDS,
    dailyGoalMinutes,
  )

  const { error: fpError } = await supabase
    .from("cognitive_fingerprints")
    .upsert(
      {
        user_id: userId,
        overall_mastery: fingerprint.overallMastery,
        topics_with_evidence: fingerprint.topicsWithEvidence,
        total_answered_questions: fingerprint.totalAnsweredQuestions,
        topics: fingerprint.topics,
        last_updated: fingerprint.lastUpdated,
      },
      { onConflict: "user_id" },
    )

  if (fpError) {
    throw new Error(`Failed to persist cognitive fingerprint: ${fpError.message}`)
  }

  const { error: planError } = await supabase
    .from("adaptive_study_plans")
    .upsert(
      {
        user_id: userId,
        daily_goal_minutes: dailyGoalMinutes,
        recommendations: studyPlan.recommendations,
        summary: {
          hasAnyEvidence: studyPlan.hasAnyEvidence,
          estimatedMinutes: studyPlan.estimatedMinutes,
          focusCount: studyPlan.focusItems.length,
          reinforceCount: studyPlan.reinforceItems.length,
          diagnosticCount: studyPlan.diagnosticItems.length,
        },
        generated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    )

  if (planError) {
    throw new Error(`Failed to persist adaptive study plan: ${planError.message}`)
  }
}

export async function loadUserLearningState(
  supabase: SupabaseClient,
  user: AuthenticatedUser,
): Promise<UserLearningState> {
  const [{ data: prefRow, error: prefError }, { data: attemptRows, error: attemptError }] =
    await Promise.all([
      supabase
        .from("user_preferences")
        .select(
          "user_id, display_name, daily_study_goal_minutes, study_reminders_enabled, progress_notifications_enabled",
        )
        .eq("user_id", user.id)
        .maybeSingle<PreferencesRow>(),
      supabase
        .from("assessment_attempts")
        .select(
          "id, user_id, client_attempt_id, assessment_id, assessment_title, completed_at, duration_seconds, total_questions, answered_questions, correct_count, overall_score, earned_weighted_score, maximum_weighted_score, topic_breakdown",
        )
        .eq("user_id", user.id)
        .order("completed_at", { ascending: true })
        .returns<AttemptRow[]>(),
    ])

  if (prefError) {
    throw new Error(`Failed to load user preferences: ${prefError.message}`)
  }
  if (attemptError) {
    throw new Error(`Failed to load assessment attempts: ${attemptError.message}`)
  }

  const attemptsList = attemptRows ?? []
  let responseRows: ResponseRow[] = []

  if (attemptsList.length > 0) {
    const attemptIds = attemptsList.map((row) => row.id)
    const { data: respData, error: respError } = await supabase
      .from("assessment_responses")
      .select(
        "attempt_id, question_id, topic_id, selected_option_index, is_correct, earned_score, max_score",
      )
      .eq("user_id", user.id)
      .in("attempt_id", attemptIds)
      .returns<ResponseRow[]>()

    if (respError) {
      throw new Error(`Failed to load assessment responses: ${respError.message}`)
    }
    responseRows = respData ?? []
  }

  return {
    user,
    preferences: mapPreferencesRow(prefRow ?? null),
    attempts: mapAttemptRowsToEvaluations(attemptsList, responseRows),
  }
}

async function upsertAttemptBatch(
  supabase: SupabaseClient,
  userId: string,
  attempts: readonly AssessmentEvaluation[],
): Promise<void> {
  if (attempts.length === 0) return

  const validationErrors = validateAttempts(attempts)
  if (validationErrors.length > 0) {
    throw new RepositoryValidationError(validationErrors.join(" "))
  }

  for (const attempt of attempts) {
    const { data: upsertedAttempt, error: attemptError } = await supabase
      .from("assessment_attempts")
      .upsert(
        {
          user_id: userId,
          client_attempt_id: attempt.id,
          assessment_id: attempt.assessmentId,
          assessment_title: attempt.assessmentTitle,
          completed_at: attempt.completedAt,
          duration_seconds: attempt.durationSeconds,
          total_questions: attempt.totalQuestions,
          answered_questions: attempt.answeredQuestions,
          correct_count: attempt.correctCount,
          overall_score: attempt.overallScore,
          earned_weighted_score: attempt.earnedWeightedScore,
          maximum_weighted_score: attempt.maximumWeightedScore,
          topic_breakdown: attempt.topicBreakdown,
        },
        { onConflict: "user_id,client_attempt_id" },
      )
      .select("id")
      .single<{ id: string }>()

    if (attemptError || !upsertedAttempt) {
      throw new Error(
        `Failed to persist assessment attempt "${attempt.id}": ${attemptError?.message ?? "unknown error"}`,
      )
    }

    if (attempt.responses.length > 0) {
      const responsePayload = attempt.responses.map((response) => ({
        attempt_id: upsertedAttempt.id,
        user_id: userId,
        question_id: response.questionId,
        topic_id: response.topicId,
        selected_option_index: response.selectedOptionIndex,
        is_correct: response.isCorrect,
        earned_score: response.earnedScore,
        max_score: response.maxScore,
      }))

      const { error: responseError } = await supabase
        .from("assessment_responses")
        .upsert(responsePayload, { onConflict: "attempt_id,question_id" })

      if (responseError) {
        throw new Error(
          `Failed to persist responses for attempt "${attempt.id}": ${responseError.message}`,
        )
      }
    }
  }
}

export async function saveUserPreferencesForUser(
  supabase: SupabaseClient,
  user: AuthenticatedUser,
  candidate: unknown,
): Promise<UserPreferences> {
  const validation = validateUserPreferences(candidate)
  if (!validation.valid) {
    throw new RepositoryValidationError(validation.errors.join(" "))
  }

  const prefs = validation.preferences

  const { error: prefError } = await supabase
    .from("user_preferences")
    .upsert(
      {
        user_id: user.id,
        display_name: prefs.displayName,
        daily_study_goal_minutes: prefs.dailyStudyGoalMinutes,
        study_reminders_enabled: prefs.studyRemindersEnabled,
        progress_notifications_enabled: prefs.progressNotificationsEnabled,
      },
      { onConflict: "user_id" },
    )

  if (prefError) {
    throw new Error(`Failed to save user preferences: ${prefError.message}`)
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        email: user.email,
        display_name: prefs.displayName,
      },
      { onConflict: "id" },
    )

  if (profileError) {
    throw new Error(`Failed to sync user profile: ${profileError.message}`)
  }

  const state = await loadUserLearningState(supabase, user)
  await syncDerivedAnalytics(
    supabase,
    user.id,
    state.attempts,
    prefs.dailyStudyGoalMinutes,
  )

  return prefs
}

export async function saveOrMergeUserLearningState(
  supabase: SupabaseClient,
  user: AuthenticatedUser,
  input: {
    attempts?: unknown
    preferences?: unknown
    mode?: "save" | "merge"
  },
): Promise<UserLearningState> {
  const currentState = await loadUserLearningState(supabase, user)
  const mode = input.mode ?? "save"

  let nextPreferences = currentState.preferences

  if (input.preferences !== undefined) {
    const validation = validateUserPreferences(input.preferences)
    if (!validation.valid) {
      throw new RepositoryValidationError(validation.errors.join(" "))
    }

    const shouldApplyPreferences =
      mode === "save" ||
      (arePreferencesDefault(currentState.preferences) &&
        !arePreferencesDefault(validation.preferences))

    if (shouldApplyPreferences) {
      nextPreferences = await saveUserPreferencesForUser(
        supabase,
        user,
        validation.preferences,
      )
    }
  }

  if (input.attempts !== undefined) {
    const validationErrors = validateAttempts(input.attempts)
    if (validationErrors.length > 0) {
      throw new RepositoryValidationError(validationErrors.join(" "))
    }

    const incomingAttempts = input.attempts as AssessmentEvaluation[]
    const existingIds = new Set(currentState.attempts.map((a) => a.id))
    const newAttempts =
      mode === "merge"
        ? incomingAttempts.filter((attempt) => !existingIds.has(attempt.id))
        : incomingAttempts

    if (newAttempts.length > 0) {
      await upsertAttemptBatch(supabase, user.id, newAttempts)
    }
  }

  const updatedState = await loadUserLearningState(supabase, user)
  await syncDerivedAnalytics(
    supabase,
    user.id,
    updatedState.attempts,
    nextPreferences.dailyStudyGoalMinutes,
  )

  return {
    user,
    attempts: updatedState.attempts,
    preferences: nextPreferences,
  }
}

export async function clearUserAssessmentHistory(
  supabase: SupabaseClient,
  user: AuthenticatedUser,
): Promise<void> {
  const state = await loadUserLearningState(supabase, user)

  const { error } = await supabase
    .from("assessment_attempts")
    .delete()
    .eq("user_id", user.id)

  if (error) {
    throw new Error(`Failed to clear assessment history: ${error.message}`)
  }

  await syncDerivedAnalytics(
    supabase,
    user.id,
    [],
    state.preferences.dailyStudyGoalMinutes,
  )
}
