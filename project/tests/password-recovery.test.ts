import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import {
  buildRecoveryRedirectUrl,
  buildSignupRedirectUrl,
  executeAuthCallback,
  hasPkceVerifierCookie,
  isRecentEmailConfirmation,
  requestPasswordResetEmail,
  resolveAuthCallbackAction,
  updateRecoveredPassword,
  type AuthCallbackClient,
  type AuthCallbackDiagnostic,
  type RecoveryAuthClient,
} from "@/lib/supabase/password-recovery"
import { sanitizeInternalRedirectPath } from "@/lib/supabase/redirects"

async function runTests() {
  console.log("=== STARTING AUTH RECOVERY & SIGNUP CONFIRMATION TESTS ===")

  // 1. Recovery & signup redirect URLs
  assert.equal(
    buildRecoveryRedirectUrl("https://adaptiq.example.com/"),
    "https://adaptiq.example.com/auth/callback?next=/update-password",
  )
  assert.equal(
    buildSignupRedirectUrl("https://adaptiq.example.com/"),
    "https://adaptiq.example.com/auth/callback",
  )

  let capturedEmail: string | null = null
  let capturedRedirectTo: string | undefined
  let signOutCalled = false

  const mockClient: RecoveryAuthClient = {
    async resetPasswordForEmail(email, options) {
      capturedEmail = email
      capturedRedirectTo = options?.redirectTo
      return { error: null }
    },
    async getUser() {
      return { data: { user: { id: "user-123" } }, error: null }
    },
    async updateUser({ password }) {
      assert.equal(password, "NewStrongPass9!")
      return { error: null }
    },
    async signOut() {
      signOutCalled = true
      return { error: null }
    },
  }

  await assert.rejects(
    () => requestPasswordResetEmail(mockClient, "   ", "https://adaptiq.example.com"),
    /email address/i,
  )

  await requestPasswordResetEmail(
    mockClient,
    "  learner@example.com  ",
    "https://adaptiq.example.com",
  )
  assert.equal(capturedEmail, "learner@example.com")
  assert.equal(
    capturedRedirectTo,
    "https://adaptiq.example.com/auth/callback?next=/update-password",
  )
  console.log("✓ Recovery & signup redirect URLs and reset request verified")

  // 2. Auth callback routing (recovery PKCE, recovery OTP, signup confirmation, expired/invalid, open redirect)
  assert.deepEqual(
    resolveAuthCallbackAction({
      code: "pkce-code-123",
      tokenHash: null,
      type: null,
      next: "/update-password",
      error: null,
      errorCode: null,
    }),
    { kind: "exchange_code", code: "pkce-code-123", targetPath: "/update-password" },
  )

  assert.deepEqual(
    resolveAuthCallbackAction({
      code: "signup-code-123",
      tokenHash: null,
      type: null,
      next: "/login?confirmed=1",
      error: null,
      errorCode: null,
    }),
    { kind: "exchange_code", code: "signup-code-123", targetPath: "/login?confirmed=1" },
  )

  assert.deepEqual(
    resolveAuthCallbackAction({
      code: null,
      tokenHash: "hash-abc",
      type: "recovery",
      next: null,
      error: null,
      errorCode: null,
    }),
    { kind: "verify_otp", tokenHash: "hash-abc", otpType: "recovery", targetPath: "/update-password" },
  )

  assert.deepEqual(
    resolveAuthCallbackAction({
      code: null,
      tokenHash: "signup-hash",
      type: "signup",
      next: null,
      error: null,
      errorCode: null,
    }),
    { kind: "verify_otp", tokenHash: "signup-hash", otpType: "signup", targetPath: "/login?confirmed=1" },
  )

  assert.deepEqual(
    resolveAuthCallbackAction({
      code: "pkce-code-123",
      tokenHash: null,
      type: null,
      next: "https://evil.example.com/phish",
      error: null,
      errorCode: null,
    }),
    { kind: "exchange_code", code: "pkce-code-123", targetPath: "/dashboard" },
  )

  assert.deepEqual(
    resolveAuthCallbackAction({
      code: null,
      tokenHash: null,
      type: "recovery",
      next: "/update-password",
      error: "access_denied",
      errorCode: "otp_expired",
    }),
    { kind: "redirect_error", targetPath: "/forgot-password?error=otp_expired" },
  )

  assert.deepEqual(
    resolveAuthCallbackAction({
      code: null,
      tokenHash: null,
      type: null,
      next: null,
      error: "access_denied",
      errorCode: "otp_expired",
    }),
    { kind: "redirect_error", targetPath: "/login?error=otp_expired" },
  )

  assert.deepEqual(
    resolveAuthCallbackAction({
      code: null,
      tokenHash: null,
      type: null,
      next: null,
      error: null,
      errorCode: null,
    }),
    { kind: "redirect_error", targetPath: "/login?error=invalid_auth_callback" },
  )
  console.log("✓ Auth callback routing for recovery, signup confirmation, expired links, and open-redirect protection verified")

  // 3. Password update validation, session guard, and signOut before /login redirect
  await assert.rejects(
    () => updateRecoveredPassword(mockClient, "short", "short"),
    /at least 8 characters/i,
  )
  await assert.rejects(
    () => updateRecoveredPassword(mockClient, "Password123", "Password456"),
    /don’t match/i,
  )

  const noSessionClient: Pick<RecoveryAuthClient, "getUser" | "updateUser" | "signOut"> = {
    async getUser() {
      return { data: { user: null }, error: null }
    },
    async updateUser() {
      throw new Error("Should not call updateUser without an active recovery session")
    },
  }
  await assert.rejects(
    () => updateRecoveredPassword(noSessionClient, "NewStrongPass9!", "NewStrongPass9!"),
    /session is missing or expired/i,
  )

  await updateRecoveredPassword(mockClient, "NewStrongPass9!", "NewStrongPass9!")
  assert.equal(signOutCalled, true)
  console.log("✓ Password update, recovery session guard, and post-update signOut verified")

  // 4. Redirect sanitization regression checks
  assert.equal(sanitizeInternalRedirectPath("/login?confirmed=1"), "/login?confirmed=1")
  assert.equal(sanitizeInternalRedirectPath("//evil.com"), "/dashboard")
  assert.equal(sanitizeInternalRedirectPath("https://evil.com/steal"), "/dashboard")
  assert.equal(sanitizeInternalRedirectPath("/\\evil.com"), "/dashboard")
  console.log("✓ Redirect sanitization verified")

  // 5. Auth callback execution: signup confirmation, failed exchange, and cookie propagation
  const fixedNow = new Date("2026-11-30T16:00:00.000Z").getTime()
  assert.equal(isRecentEmailConfirmation("2026-11-30T15:58:00.000Z", fixedNow), true)
  assert.equal(isRecentEmailConfirmation("2026-11-30T15:00:00.000Z", fixedNow), false)
  assert.equal(isRecentEmailConfirmation(null, fixedNow), false)

  // 5a. Successful signup confirmation (PKCE code without ?next=, recent email_confirmed_at)
  let currentPath = "/dashboard"
  const cookieJar = new Map<string, string>()
  let callbackSignOutCount = 0

  const retarget = (nextPath: string) => {
    // Simulates retargetResponse copying cookies from old response to new response
    const snapshot = new Map(cookieJar)
    cookieJar.clear()
    snapshot.forEach((v, k) => cookieJar.set(k, v))
    currentPath = nextPath
  }

  const signupCallbackClient: AuthCallbackClient = {
    async exchangeCodeForSession(code) {
      assert.equal(code, "signup-pkce-code")
      cookieJar.set("sb-access-token", "session-jwt")
      return { error: null }
    },
    async verifyOtp() {
      return { error: null }
    },
    async getUser() {
      return {
        data: {
          user: {
            id: "user-signup-1",
            email_confirmed_at: "2026-11-30T15:59:30.000Z",
          },
        },
        error: null,
      }
    },
    async signOut() {
      callbackSignOutCount += 1
      cookieJar.set("sb-access-token", "")
      return { error: null }
    },
  }

  const signupDiagnostics: AuthCallbackDiagnostic[] = []
  const signupResult = await executeAuthCallback({
    action: resolveAuthCallbackAction({
      code: "signup-pkce-code",
      tokenHash: null,
      type: null,
      next: null,
      error: null,
      errorCode: null,
    }),
    authClient: signupCallbackClient,
    onRetarget: retarget,
    hasPkceVerifier: true,
    onDiagnostic: (event) => signupDiagnostics.push(event),
    nowMs: fixedNow,
  })
  assert.deepEqual(signupResult, { targetPath: "/login?confirmed=1", ok: true })
  assert.equal(currentPath, "/login?confirmed=1")
  assert.equal(callbackSignOutCount, 1)
  assert.equal(cookieJar.get("sb-access-token"), "")
  assert.deepEqual(signupDiagnostics, [
    {
      actionKind: "exchange_code",
      hasCode: true,
      hasPkceVerifier: true,
      exchangeSucceeded: true,
      errorMessage: null,
      errorStatus: null,
      getUserSucceeded: true,
      redirectTo: "/login?confirmed=1",
    },
  ])

  // 5b. Failed code exchange WITH PKCE verifier present preserves cookies and redirects to /login?error=auth_callback_failed
  currentPath = "/dashboard"
  cookieJar.clear()
  const failedDiagnostics: AuthCallbackDiagnostic[] = []
  const failedExchangeClient: AuthCallbackClient = {
    async exchangeCodeForSession() {
      cookieJar.set("sb-code-verifier", "cleared")
      return { error: { message: "invalid flow state", status: 400 } }
    },
    async verifyOtp() {
      return { error: null }
    },
    async getUser() {
      return { data: { user: null }, error: null }
    },
    async signOut() {
      return { error: null }
    },
  }

  const failedResult = await executeAuthCallback({
    action: resolveAuthCallbackAction({
      code: "bad-code",
      tokenHash: null,
      type: null,
      next: null,
      error: null,
      errorCode: null,
    }),
    authClient: failedExchangeClient,
    onRetarget: retarget,
    hasPkceVerifier: true,
    onDiagnostic: (event) => failedDiagnostics.push(event),
    nowMs: fixedNow,
  })
  assert.deepEqual(failedResult, { targetPath: "/login?error=auth_callback_failed", ok: false })
  assert.equal(currentPath, "/login?error=auth_callback_failed")
  assert.equal(cookieJar.get("sb-code-verifier"), "cleared")
  assert.deepEqual(failedDiagnostics, [
    {
      actionKind: "exchange_code",
      hasCode: true,
      hasPkceVerifier: true,
      exchangeSucceeded: false,
      errorMessage: "invalid flow state",
      errorStatus: 400,
      getUserSucceeded: null,
      redirectTo: "/login?error=auth_callback_failed",
    },
  ])

  // 5c. Missing PKCE verifier cookie detection & redirect to /login?error=pkce_verifier_missing
  assert.equal(hasPkceVerifierCookie([]), false)
  assert.equal(hasPkceVerifierCookie([{ name: "sb-ref-auth-token-code-verifier", value: "" }]), false)
  assert.equal(hasPkceVerifierCookie([{ name: "sb-ref-auth-token-code-verifier", value: "verifier" }]), true)
  assert.equal(hasPkceVerifierCookie([{ name: "sb-ref-auth-token-flow-abc12345-code-verifier", value: "verifier" }]), true)

  currentPath = "/dashboard"
  const missingVerifierDiagnostics: AuthCallbackDiagnostic[] = []
  const missingVerifierResult = await executeAuthCallback({
    action: resolveAuthCallbackAction({
      code: "signup-pkce-code",
      tokenHash: null,
      type: null,
      next: null,
      error: null,
      errorCode: null,
    }),
    authClient: failedExchangeClient,
    onRetarget: retarget,
    hasPkceVerifier: false,
    onDiagnostic: (event) => missingVerifierDiagnostics.push(event),
    nowMs: fixedNow,
  })
  assert.deepEqual(missingVerifierResult, { targetPath: "/login?error=pkce_verifier_missing", ok: false })
  assert.equal(currentPath, "/login?error=pkce_verifier_missing")
  assert.equal(missingVerifierDiagnostics[0]?.hasPkceVerifier, false)

  // 5d. Proxy skips /auth/callback
  const proxySource = fs.readFileSync(
    path.resolve(process.cwd(), "lib/supabase/proxy.ts"),
    "utf8",
  )
  assert.match(proxySource, /pathname\.startsWith\("\/auth\/callback"\)/)
  console.log("✓ Callback execution, signup confirmation, missing PKCE verifier, failed code exchange, and cookie propagation verified")

  // 6. Login & Forgot-Password error banner layout regression checks
  const authFormsSource = fs.readFileSync(
    path.resolve(process.cwd(), "components/auth/auth-forms.tsx"),
    "utf8",
  )
  assert.match(authFormsSource, /export function LoginForm\(\{\s*onSubmit,\s*banner\s*\}/)
  assert.match(authFormsSource, /export function ForgotPasswordForm\(\{\s*onSubmit,\s*banner\s*\}/)
  assert.match(authFormsSource, /<AuthCard[^>]*>[\s\S]*?\{banner\}[\s\S]*?<form className="auth-form"/)

  const supabaseViewsSource = fs.readFileSync(
    path.resolve(process.cwd(), "components/auth/supabase-auth-views.tsx"),
    "utf8",
  )
  assert.match(supabaseViewsSource, /<LoginForm onSubmit=\{handleLogin\} banner=\{/)
  assert.match(supabaseViewsSource, /<ForgotPasswordForm onSubmit=\{handleForgotPassword\} banner=\{banner\}/)

  const globalsCssSource = fs.readFileSync(
    path.resolve(process.cwd(), "app/globals.css"),
    "utf8",
  )
  assert.match(globalsCssSource, /\.auth-feedback\s*\{[^}]*width:\s*100%/)
  assert.match(globalsCssSource, /\.auth-feedback\s*\{[^}]*overflow-wrap:\s*anywhere/)
  console.log("✓ Login & forgot-password error banner layout inside AuthCard verified")

  console.log("=== ALL AUTH RECOVERY & SIGNUP CONFIRMATION TESTS PASSED ===")
}

void runTests().catch((error) => {
  console.error("Auth recovery & signup tests failed:", error)
  process.exit(1)
})
