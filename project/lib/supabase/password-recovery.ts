import type { EmailOtpType } from "@supabase/supabase-js"
import { sanitizeInternalRedirectPath } from "./redirects"

export interface RecoveryAuthClient {
  resetPasswordForEmail(
    email: string,
    options?: { redirectTo?: string },
  ): Promise<{ error: { message: string } | null }>
  getUser(): Promise<{
    data: { user: { id: string } | null }
    error: { message: string } | null
  }>
  updateUser(attributes: { password: string }): Promise<{ error: { message: string } | null }>
  signOut?: () => Promise<{ error: { message: string } | null }>
}

export const ALLOWED_AUTH_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "recovery",
  "invite",
  "magiclink",
  "email_change",
  "email",
])

export function buildRecoveryRedirectUrl(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "")
  return `${cleanOrigin}/auth/callback?next=/update-password`
}

export function buildSignupRedirectUrl(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "")
  return `${cleanOrigin}/auth/callback`
}

export function formatRecoveryError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes("otp_expired") || lower.includes("expired") || lower.includes("invalid")) {
    return "Your password reset link is invalid or has expired. Please request a new reset link."
  }
  if (lower.includes("rate limit") || lower.includes("too many requests") || lower.includes("security purposes")) {
    return "Too many reset requests. Please wait a moment before trying again."
  }
  if (lower.includes("same password") || lower.includes("should be different")) {
    return "Please choose a new password that differs from your current password."
  }
  return message
}

export async function requestPasswordResetEmail(
  authClient: Pick<RecoveryAuthClient, "resetPasswordForEmail">,
  rawEmail: string,
  origin: string,
): Promise<void> {
  const email = rawEmail.trim()
  if (!email) {
    throw new Error("Please enter your email address.")
  }

  const { error } = await authClient.resetPasswordForEmail(email, {
    redirectTo: buildRecoveryRedirectUrl(origin),
  })

  if (error) {
    throw new Error(formatRecoveryError(error.message))
  }
}

export async function updateRecoveredPassword(
  authClient: Pick<RecoveryAuthClient, "getUser" | "updateUser" | "signOut">,
  password: string,
  confirmPassword: string,
): Promise<void> {
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters long.")
  }
  if (password !== confirmPassword) {
    throw new Error("Passwords don’t match. Make sure both password fields are identical.")
  }

  const { data: userData, error: userError } = await authClient.getUser()
  if (userError || !userData.user) {
    throw new Error(
      "Your password reset session is missing or expired. Please request a new reset link.",
    )
  }

  const { error } = await authClient.updateUser({ password })
  if (error) {
    throw new Error(formatRecoveryError(error.message))
  }

  // Clear the temporary recovery session so the user can sign in cleanly on /login
  if (authClient.signOut) {
    await authClient.signOut()
  }
}

export type AuthCallbackAction =
  | { kind: "exchange_code"; code: string; targetPath: string }
  | { kind: "verify_otp"; tokenHash: string; otpType: EmailOtpType; targetPath: string }
  | { kind: "redirect_error"; targetPath: string }

export interface AuthCallbackClient {
  exchangeCodeForSession(code: string): Promise<{
    error: { message: string; status?: number } | null
  }>
  verifyOtp(params: {
    token_hash: string
    type: EmailOtpType
  }): Promise<{ error: { message: string; status?: number } | null }>
  getUser(): Promise<{
    data: { user: { id: string; email_confirmed_at?: string | null } | null }
    error: { message: string; status?: number } | null
  }>
  signOut(): Promise<{ error: { message: string; status?: number } | null }>
}

export interface AuthCallbackDiagnostic {
  actionKind: AuthCallbackAction["kind"]
  hasCode: boolean
  hasPkceVerifier: boolean
  exchangeSucceeded: boolean | null
  errorMessage: string | null
  errorStatus: number | null
  getUserSucceeded: boolean | null
  redirectTo: string
}

export function hasPkceVerifierCookie(
  cookies: ReadonlyArray<{ name: string; value?: string }>,
): boolean {
  return cookies.some(
    (cookie) =>
      cookie.name.endsWith("-code-verifier") &&
      typeof cookie.value === "string" &&
      cookie.value.length > 0,
  )
}

export function isRecentEmailConfirmation(
  emailConfirmedAt: string | null | undefined,
  nowMs: number = Date.now(),
  windowMs: number = 5 * 60 * 1000,
): boolean {
  if (!emailConfirmedAt) return false
  const confirmedAtMs = new Date(emailConfirmedAt).getTime()
  if (Number.isNaN(confirmedAtMs)) return false
  return confirmedAtMs >= nowMs - windowMs && confirmedAtMs <= nowMs + 60 * 1000
}

export async function executeAuthCallback(params: {
  action: AuthCallbackAction
  authClient: AuthCallbackClient
  onRetarget: (targetPath: string) => void
  hasPkceVerifier?: boolean
  onDiagnostic?: (event: AuthCallbackDiagnostic) => void
  nowMs?: number
}): Promise<{ targetPath: string; ok: boolean }> {
  const {
    action,
    authClient,
    onRetarget,
    hasPkceVerifier = false,
    onDiagnostic,
    nowMs = Date.now(),
  } = params

  const emitDiagnostic = (event: AuthCallbackDiagnostic) => {
    onDiagnostic?.(event)
  }

  if (action.kind === "redirect_error") {
    emitDiagnostic({
      actionKind: action.kind,
      hasCode: false,
      hasPkceVerifier,
      exchangeSucceeded: null,
      errorMessage: null,
      errorStatus: null,
      getUserSucceeded: null,
      redirectTo: action.targetPath,
    })
    return { targetPath: action.targetPath, ok: false }
  }

  if (action.kind === "exchange_code") {
    const { error } = await authClient.exchangeCodeForSession(action.code)
    if (error) {
      const errorPath =
        action.targetPath === "/update-password"
          ? "/forgot-password?error=otp_expired"
          : !hasPkceVerifier
            ? "/login?error=pkce_verifier_missing"
            : "/login?error=auth_callback_failed"
      onRetarget(errorPath)
      emitDiagnostic({
        actionKind: action.kind,
        hasCode: true,
        hasPkceVerifier,
        exchangeSucceeded: false,
        errorMessage: error.message,
        errorStatus: typeof error.status === "number" ? error.status : null,
        getUserSucceeded: null,
        redirectTo: errorPath,
      })
      return { targetPath: errorPath, ok: false }
    }

    let finalPath = action.targetPath
    let getUserSucceeded: boolean | null = null

    if (finalPath === "/dashboard") {
      const { data: userData, error: userError } = await authClient.getUser()
      getUserSucceeded = !userError && Boolean(userData?.user)
      if (isRecentEmailConfirmation(userData?.user?.email_confirmed_at, nowMs)) {
        finalPath = "/login?confirmed=1"
        onRetarget(finalPath)
        await authClient.signOut()
        emitDiagnostic({
          actionKind: action.kind,
          hasCode: true,
          hasPkceVerifier,
          exchangeSucceeded: true,
          errorMessage: null,
          errorStatus: null,
          getUserSucceeded,
          redirectTo: finalPath,
        })
        return { targetPath: finalPath, ok: true }
      }
    }

    if (finalPath.startsWith("/login")) {
      await authClient.signOut()
    }

    emitDiagnostic({
      actionKind: action.kind,
      hasCode: true,
      hasPkceVerifier,
      exchangeSucceeded: true,
      errorMessage: null,
      errorStatus: null,
      getUserSucceeded,
      redirectTo: finalPath,
    })
    return { targetPath: finalPath, ok: true }
  }

  const { error } = await authClient.verifyOtp({
    token_hash: action.tokenHash,
    type: action.otpType,
  })

  if (error) {
    const errorPath =
      action.otpType === "recovery" || action.targetPath === "/update-password"
        ? "/forgot-password?error=otp_expired"
        : "/login?error=auth_callback_failed"
    onRetarget(errorPath)
    emitDiagnostic({
      actionKind: action.kind,
      hasCode: false,
      hasPkceVerifier,
      exchangeSucceeded: false,
      errorMessage: error.message,
      errorStatus: typeof error.status === "number" ? error.status : null,
      getUserSucceeded: null,
      redirectTo: errorPath,
    })
    return { targetPath: errorPath, ok: false }
  }

  if (action.targetPath.startsWith("/login")) {
    await authClient.signOut()
  }

  emitDiagnostic({
    actionKind: action.kind,
    hasCode: false,
    hasPkceVerifier,
    exchangeSucceeded: true,
    errorMessage: null,
    errorStatus: null,
    getUserSucceeded: null,
    redirectTo: action.targetPath,
  })
  return { targetPath: action.targetPath, ok: true }
}

export function resolveAuthCallbackAction(params: {
  code: string | null
  tokenHash: string | null
  type: string | null
  next: string | null
  error: string | null
  errorCode: string | null
}): AuthCallbackAction {
  const safeNext = sanitizeInternalRedirectPath(params.next, "/dashboard")

  if (params.error || params.errorCode) {
    const isRecoveryFlow = safeNext === "/update-password" || params.type === "recovery"
    if (params.errorCode === "otp_expired") {
      return {
        kind: "redirect_error",
        targetPath: isRecoveryFlow
          ? "/forgot-password?error=otp_expired"
          : "/login?error=otp_expired",
      }
    }
    return {
      kind: "redirect_error",
      targetPath: isRecoveryFlow
        ? "/forgot-password?error=auth_callback_failed"
        : "/login?error=auth_callback_failed",
    }
  }

  if (params.code) {
    return {
      kind: "exchange_code",
      code: params.code,
      targetPath: safeNext,
    }
  }

  if (params.tokenHash && params.type && ALLOWED_AUTH_OTP_TYPES.has(params.type as EmailOtpType)) {
    const otpType = params.type as EmailOtpType
    let targetPath = safeNext
    if (!params.next) {
      if (otpType === "recovery") {
        targetPath = "/update-password"
      } else if (otpType === "signup" || otpType === "email") {
        targetPath = "/login?confirmed=1"
      }
    }
    return {
      kind: "verify_otp",
      tokenHash: params.tokenHash,
      otpType,
      targetPath,
    }
  }

  return {
    kind: "redirect_error",
    targetPath: "/login?error=invalid_auth_callback",
  }
}
