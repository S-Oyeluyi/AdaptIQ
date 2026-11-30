export interface RecoveryAuthClient {
  resetPasswordForEmail(email: string): Promise<{ error: { message: string } | null }>
  verifyOtp(params: {
    email: string
    token: string
    type: "recovery"
  }): Promise<{ error: { message: string } | null }>
  getUser(): Promise<{
    data: { user: { id: string } | null }
    error: { message: string } | null
  }>
  updateUser(attributes: { password: string }): Promise<{ error: { message: string } | null }>
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.replace(/\s+/g, "").trim()
}

export function validateRecoveryCode(raw: string): string {
  const code = normalizeRecoveryCode(raw)
  if (!/^\d{6}$/.test(code)) {
    throw new Error("Please enter the 6-digit verification code sent to your email.")
  }
  return code
}

export function formatRecoveryError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes("otp_expired") || lower.includes("expired") || lower.includes("invalid token") || lower.includes("token has expired")) {
    return "That 6-digit code is invalid or has expired. Please request a new code."
  }
  if (lower.includes("rate limit") || lower.includes("too many requests") || lower.includes("security purposes")) {
    return "Too many attempts. Please wait a moment before requesting or verifying another code."
  }
  if (lower.includes("same password") || lower.includes("should be different")) {
    return "Please choose a new password that differs from your current password."
  }
  return message
}

export async function requestRecoveryOtp(
  authClient: Pick<RecoveryAuthClient, "resetPasswordForEmail">,
  rawEmail: string,
): Promise<void> {
  const email = rawEmail.trim()
  if (!email) {
    throw new Error("Please enter your email address.")
  }

  const { error } = await authClient.resetPasswordForEmail(email)
  if (error) {
    throw new Error(formatRecoveryError(error.message))
  }
}

export async function verifyRecoveryOtp(
  authClient: Pick<RecoveryAuthClient, "verifyOtp">,
  rawEmail: string,
  rawToken: string,
): Promise<void> {
  const email = rawEmail.trim()
  if (!email) {
    throw new Error("Email address is required to verify your recovery code.")
  }

  const token = validateRecoveryCode(rawToken)
  const { error } = await authClient.verifyOtp({
    email,
    token,
    type: "recovery",
  })

  if (error) {
    throw new Error(formatRecoveryError(error.message))
  }
}

export async function updateRecoveredPassword(
  authClient: Pick<RecoveryAuthClient, "getUser" | "updateUser">,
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
      "Your recovery session is missing or expired. Please verify a new 6-digit code.",
    )
  }

  const { error } = await authClient.updateUser({ password })
  if (error) {
    throw new Error(formatRecoveryError(error.message))
  }
}
