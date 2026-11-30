"use client"

import { useState, type FormEvent, Suspense } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Check, KeyRound, Mail } from "lucide-react"
import {
  AuthButton,
  AuthInput,
  LoginForm,
  PasswordInput,
  PasswordStrength,
  SignupForm,
  UpdatePasswordForm,
  type AuthValues,
} from "@/components/auth/auth-forms"
import { AuthCard } from "@/components/auth/auth-layout"
import { createClient } from "@/lib/supabase/client"
import {
  requestRecoveryOtp,
  updateRecoveredPassword,
  verifyRecoveryOtp,
} from "@/lib/supabase/password-recovery"
import { sanitizeInternalRedirectPath } from "@/lib/supabase/redirects"

function asTrimmedString(value: string | boolean | undefined): string {
  return typeof value === "string" ? value.trim() : ""
}

function asString(value: string | boolean | undefined): string {
  return typeof value === "string" ? value : ""
}

function formatLoginError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes("email not confirmed")) {
    return "Please verify your email address before signing in. Check your inbox for the confirmation link."
  }
  if (lower.includes("invalid login credentials")) {
    return "Invalid email or password. Please check your credentials and try again."
  }
  return message
}

function LoginFormWithParams() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const nextPath = sanitizeInternalRedirectPath(searchParams.get("next"), "/dashboard")
  const callbackError = searchParams.get("error")

  async function handleLogin(values: AuthValues) {
    const email = asTrimmedString(values.email)
    const password = asString(values.password)

    if (!email || !password) {
      throw new Error("Please enter both your email address and password.")
    }

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      throw new Error(formatLoginError(error.message))
    }

    router.replace(nextPath)
    router.refresh()
  }

  return (
    <>
      {callbackError && (
        <p className="auth-feedback error" role="status" aria-live="polite" style={{ marginBottom: "12px" }}>
          {callbackError === "auth_callback_failed"
            ? "We couldn’t verify that authentication link. Please sign in or request a new link."
            : "The authentication link was invalid or incomplete. Please try again."}
        </p>
      )}
      <LoginForm onSubmit={handleLogin} />
    </>
  )
}

export function SupabaseLoginForm() {
  return (
    <Suspense fallback={<LoginForm />}>
      <LoginFormWithParams />
    </Suspense>
  )
}

export function SupabaseSignupForm() {
  const router = useRouter()

  async function handleSignup(values: AuthValues) {
    const displayName = asTrimmedString(values.name)
    const email = asTrimmedString(values.email)
    const password = asString(values.password)
    const confirmPassword = asString(values.confirmPassword)
    const terms = Boolean(values.terms)

    if (!displayName) {
      throw new Error("Please enter your full name.")
    }
    if (!email) {
      throw new Error("Please enter a valid email address.")
    }
    if (password.length < 8) {
      throw new Error("Password must be at least 8 characters long.")
    }
    if (password !== confirmPassword) {
      throw new Error("Passwords don’t match. Make sure both password fields are identical.")
    }
    if (!terms) {
      throw new Error("Please agree to the Terms of Service and Privacy Policy to continue.")
    }

    const supabase = createClient()
    const emailRedirectTo = `${window.location.origin}/auth/callback`
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: displayName,
          full_name: displayName,
        },
        emailRedirectTo,
      },
    })

    if (error) {
      throw new Error(error.message)
    }

    if (data.session) {
      router.replace("/dashboard")
      router.refresh()
    }
  }

  return <SignupForm onSubmit={handleSignup} />
}

type RecoveryStep = "request" | "verify" | "update"

export function SupabaseForgotPasswordForm() {
  const router = useRouter()
  const [step, setStep] = useState<RecoveryStep>("request")
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null)

  const passwordsMismatch = Boolean(password && confirmPassword && password !== confirmPassword)

  async function handleRequestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice(null)
    setLoading(true)
    try {
      const supabase = createClient()
      await requestRecoveryOtp(supabase.auth, email)
      setEmail(email.trim())
      setStep("verify")
      setNotice({
        kind: "success",
        text: "If an account exists for that email, a 6-digit recovery code is on its way.",
      })
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : "We couldn’t send the recovery code. Please try again.",
      })
    } finally {
      setLoading(false)
    }
  }

  async function handleResendCode() {
    setNotice(null)
    setLoading(true)
    try {
      const supabase = createClient()
      await requestRecoveryOtp(supabase.auth, email)
      setNotice({
        kind: "success",
        text: "A fresh 6-digit recovery code has been sent to your email.",
      })
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : "We couldn’t resend the recovery code. Please try again.",
      })
    } finally {
      setLoading(false)
    }
  }

  async function handleVerifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice(null)
    setLoading(true)
    try {
      const supabase = createClient()
      await verifyRecoveryOtp(supabase.auth, email, code)
      setStep("update")
      setNotice({
        kind: "success",
        text: "Code verified. Choose a new password for your account.",
      })
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : "We couldn’t verify that code. Please check it and try again.",
      })
    } finally {
      setLoading(false)
    }
  }

  async function handleUpdatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (passwordsMismatch) {
      setNotice(null)
      return
    }
    setNotice(null)
    setLoading(true)
    try {
      const supabase = createClient()
      await updateRecoveredPassword(supabase.auth, password, confirmPassword)
      setNotice({
        kind: "success",
        text: "Your password has been updated. Redirecting to your dashboard…",
      })
      router.replace("/dashboard")
      router.refresh()
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : "We couldn’t update your password. Please try again.",
      })
    } finally {
      setLoading(false)
    }
  }

  const feedback = notice && (
    <p className={`auth-feedback ${notice.kind}`} role="status" aria-live="polite">
      {notice.kind === "success" && <Check aria-hidden="true" />}
      {notice.text}
    </p>
  )

  if (step === "verify") {
    return (
      <AuthCard
        eyebrow="VERIFY RECOVERY CODE"
        title="Enter your 6-digit code"
        description={`Enter the 6-digit code sent to ${email} to verify your identity.`}
      >
        <form className="auth-form" onSubmit={handleVerifyCode}>
          <AuthInput
            id="recovery-code"
            label="6-digit recovery code"
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder="123456"
            autoComplete="one-time-code"
            value={code}
            onChange={(value) => setCode(value.replace(/[^\d]/g, "").slice(0, 6))}
            icon={<KeyRound />}
          />
          <div className="auth-inline-options">
            <button
              type="button"
              className="auth-text-link"
              style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }}
              disabled={loading}
              onClick={handleResendCode}
            >
              Resend code
            </button>
            <button
              type="button"
              className="auth-text-link"
              style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }}
              disabled={loading}
              onClick={() => {
                setCode("")
                setNotice(null)
                setStep("request")
              }}
            >
              Change email
            </button>
          </div>
          {feedback}
          <AuthButton loading={loading}>Verify code</AuthButton>
        </form>
        <div className="auth-switch">
          <Link href="/login" className="auth-back-to-login">← Back to sign in</Link>
        </div>
      </AuthCard>
    )
  }

  if (step === "update") {
    return (
      <AuthCard
        eyebrow="SECURE YOUR ACCOUNT"
        title="Create a new password"
        description="Choose a strong password you haven’t used before."
      >
        <form className="auth-form" onSubmit={handleUpdatePassword}>
          <PasswordInput
            id="password"
            label="New password"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
          />
          <PasswordStrength password={password} />
          <PasswordInput
            id="confirm-password"
            label="Confirm new password"
            placeholder="Re-enter your password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            ariaInvalid={passwordsMismatch}
            ariaDescribedBy={passwordsMismatch ? "recovery-password-mismatch" : undefined}
          />
          {passwordsMismatch && (
            <p id="recovery-password-mismatch" className="auth-field-error" role="alert">
              Passwords don’t match. Make sure both password fields are identical.
            </p>
          )}
          {feedback}
          <AuthButton loading={loading}>Update password</AuthButton>
        </form>
        <div className="auth-switch">
          <Link href="/login" className="auth-back-to-login">← Back to sign in</Link>
        </div>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      eyebrow="ACCOUNT RECOVERY"
      title="Forgot your password?"
      description="Enter the email linked to your account and we’ll send you a 6-digit recovery code."
    >
      <form className="auth-form" onSubmit={handleRequestCode}>
        <AuthInput
          id="email"
          label="Email address"
          type="email"
          placeholder="you@university.edu"
          autoComplete="email"
          value={email}
          onChange={setEmail}
          icon={<Mail />}
        />
        {feedback}
        <AuthButton loading={loading}>Send recovery code</AuthButton>
      </form>
      <div className="auth-switch">
        <Link href="/login" className="auth-back-to-login">← Back to sign in</Link>
      </div>
    </AuthCard>
  )
}

export function SupabaseUpdatePasswordForm() {
  const router = useRouter()

  async function handleUpdatePassword(values: AuthValues) {
    const password = asString(values.password)
    const confirmPassword = asString(values.confirmPassword)

    const supabase = createClient()
    await updateRecoveredPassword(supabase.auth, password, confirmPassword)

    router.replace("/dashboard")
    router.refresh()
  }

  return <UpdatePasswordForm onSubmit={handleUpdatePassword} />
}
