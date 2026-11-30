import assert from "node:assert/strict"
import {
  normalizeRecoveryCode,
  requestRecoveryOtp,
  updateRecoveredPassword,
  validateRecoveryCode,
  verifyRecoveryOtp,
  type RecoveryAuthClient,
} from "@/lib/supabase/password-recovery"

async function runTests() {
  console.log("=== STARTING PASSWORD RECOVERY OTP TESTS ===")

  // 1. Code normalization & validation
  assert.equal(normalizeRecoveryCode(" 123 456 "), "123456")
  assert.equal(validateRecoveryCode(" 482910 "), "482910")
  assert.throws(() => validateRecoveryCode("12345"), /6-digit/)
  assert.throws(() => validateRecoveryCode("12ab56"), /6-digit/)
  assert.throws(() => validateRecoveryCode(""), /6-digit/)
  console.log("✓ 6-digit OTP validation verified")

  // 2. Request recovery OTP
  let requestedEmail: string | null = null
  const mockClient: RecoveryAuthClient = {
    async resetPasswordForEmail(email) {
      requestedEmail = email
      return { error: null }
    },
    async verifyOtp({ email, token, type }) {
      assert.equal(email, "learner@example.com")
      assert.equal(token, "654321")
      assert.equal(type, "recovery")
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

  await assert.rejects(() => requestRecoveryOtp(mockClient, "   "), /email address/i)
  await requestRecoveryOtp(mockClient, "  learner@example.com  ")
  assert.equal(requestedEmail, "learner@example.com")
  console.log("✓ Recovery OTP request verified")

  // 3. Verify recovery OTP & error mapping
  await assert.rejects(() => verifyRecoveryOtp(mockClient, "learner@example.com", "12"), /6-digit/)
  await verifyRecoveryOtp(mockClient, "learner@example.com", "654 321")

  const expiredClient: Pick<RecoveryAuthClient, "verifyOtp"> = {
    async verifyOtp() {
      return { error: { message: "Email link is invalid or has expired (otp_expired)" } }
    },
  }
  await assert.rejects(
    () => verifyRecoveryOtp(expiredClient, "learner@example.com", "654321"),
    /invalid or has expired/i,
  )
  console.log("✓ Recovery OTP verification and otp_expired error mapping verified")

  // 4. Update password validation & session requirement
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
      throw new Error("Should not call updateUser without a session")
    },
  }
  await assert.rejects(
    () => updateRecoveredPassword(noSessionClient, "NewStrongPass9!", "NewStrongPass9!"),
    /session is missing or expired/i,
  )

  await updateRecoveredPassword(mockClient, "NewStrongPass9!", "NewStrongPass9!")
  console.log("✓ Password update and session guard verified")

  console.log("=== ALL PASSWORD RECOVERY OTP TESTS PASSED ===")
}

void runTests().catch((error) => {
  console.error("Password recovery tests failed:", error)
  process.exit(1)
})
