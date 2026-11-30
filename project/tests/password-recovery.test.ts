import assert from "node:assert/strict"
import {
  buildRecoveryRedirectUrl,
  requestPasswordResetEmail,
  resolveAuthCallbackAction,
  updateRecoveredPassword,
  type RecoveryAuthClient,
} from "@/lib/supabase/password-recovery"

async function runTests() {
  console.log("=== STARTING PASSWORD RECOVERY LINK & CALLBACK TESTS ===")

  // 1. Recovery redirect URL & email request
  assert.equal(
    buildRecoveryRedirectUrl("https://adaptiq.example.com/"),
    "https://adaptiq.example.com/auth/callback?next=/update-password",
  )

  let capturedEmail: string | null = null
  let capturedRedirectTo: string | undefined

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
  console.log("✓ Recovery email request & redirectTo verified")

  // 2. Auth callback routing (PKCE code, OTP token_hash, otp_expired, open redirect)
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
  console.log("✓ Auth callback routing, recovery target, and open-redirect protection verified")

  // 3. Password update validation & recovery session requirement
  await assert.rejects(
    () => updateRecoveredPassword(mockClient, "short", "short"),
    /at least 8 characters/i,
  )
  await assert.rejects(
    () => updateRecoveredPassword(mockClient, "Password123", "Password456"),
    /don’t match/i,
  )

  const noSessionClient: Pick<RecoveryAuthClient, "getUser" | "updateUser"> = {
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
  console.log("✓ Password update and recovery session guard verified")

  console.log("=== ALL PASSWORD RECOVERY LINK & CALLBACK TESTS PASSED ===")
}

void runTests().catch((error) => {
  console.error("Password recovery tests failed:", error)
  process.exit(1)
})
