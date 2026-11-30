"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowRight, Check } from "lucide-react"
import {
  ForgotPasswordForm,
  LoginForm,
  SignupForm,
  UpdatePasswordForm,
  type AuthValues,
} from "@/components/auth/auth-forms"
import { AuthCard } from "@/components/auth/auth-layout"
import { createClient } from "@/lib/supabase/client"
import {
  buildSignupRedirectUrl,
  requestPasswordResetEmail,
  updateRecoveredPassword,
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
  const statusMessage = searchParams.get("message")
  const emailConfirmed = searchParams.get("confirmed") === "1"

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

  const successBanner =
    statusMessage === "password_updated"
      ? "Your password has been updated. Sign in with your new password."
      : emailConfirmed
        ? "Email confirmed! You can now sign in with your account."
        : null

  const banner = (
    <>
      {successBanner && (
        <p className="auth-feedback success" role="status" aria-live="polite" style={{ marginBottom: "16px" }}>
          <Check aria-hidden="true" />
          <span>{successBanner}</span>
        </p>
      )}
      {callbackError && (
        <p className="auth-feedback error" role="status" aria-live="polite" style={{ marginBottom: "16px" }}>
          <span>
            {callbackError === "otp_expired"
              ? "That authentication link has expired. Please sign in or request a new link."
              : callbackError === "pkce_verifier_missing"
                ? "Please open the confirmation link in the same browser where you signed up, or sign in directly."
                : callbackError === "auth_callback_failed"
                  ? "We couldn’t verify that authentication link. Please sign in or request a new link."
                  : "The authentication link was invalid or incomplete. Please try again."}
          </span>
        </p>
      )}
    </>
  )

  return <LoginForm onSubmit={handleLogin} banner={(successBanner || callbackError) ? banner : undefined} />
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
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null)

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
    const emailRedirectTo = buildSignupRedirectUrl(window.location.origin)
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
      const lower = error.message.toLowerCase()
      if (lower.includes("already registered") || lower.includes("already exists")) {
        throw new Error(
          "An account with this email already exists. Please sign in or reset your password.",
        )
      }
      throw new Error(error.message)
    }

    // Supabase returns an empty identities array when email enumeration protection is on for an existing email
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error(
        "An account with this email already exists. Please sign in or reset your password.",
      )
    }

    if (data.session && data.user?.email_confirmed_at) {
      router.replace("/dashboard")
      router.refresh()
      return
    }

    setConfirmationEmail(email)
  }

  if (confirmationEmail) {
    return (
      <AuthCard
        eyebrow="VERIFY YOUR EMAIL"
        title="Check your inbox"
        description={`We sent a confirmation link to ${confirmationEmail}.`}
        size="wide"
      >
        <p className="auth-feedback success" role="status" aria-live="polite">
          <Check aria-hidden="true" />
          Account created! Check your email to confirm your address.
        </p>
        <p className="auth-card-description" style={{ marginTop: "14px", marginBottom: "20px" }}>
          You must confirm your email address using the link in your inbox before signing in to your AdaptIQ account.
        </p>
        <Link href="/login" className="auth-submit" style={{ textDecoration: "none" }}>
          Go to sign in <ArrowRight aria-hidden="true" />
        </Link>
        <div className="auth-switch">
          Need to use a different email?{" "}
          <button
            type="button"
            className="auth-text-link"
            style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }}
            onClick={() => setConfirmationEmail(null)}
          >
            Back to signup
          </button>
        </div>
      </AuthCard>
    )
  }

  return <SignupForm onSubmit={handleSignup} />
}

function ForgotPasswordWithParams() {
  const searchParams = useSearchParams()
  const callbackError = searchParams.get("error")

  async function handleForgotPassword(values: AuthValues) {
    const email = asTrimmedString(values.email)
    const supabase = createClient()
    await requestPasswordResetEmail(supabase.auth, email, window.location.origin)
  }

  const banner = callbackError ? (
    <p className="auth-feedback error" role="status" aria-live="polite" style={{ marginBottom: "16px" }}>
      <span>
        {callbackError === "otp_expired"
          ? "Your password reset link has expired or was already used. Request a new reset link below."
          : "We couldn’t verify your password reset link. Please request a new reset link below."}
      </span>
    </p>
  ) : undefined

  return <ForgotPasswordForm onSubmit={handleForgotPassword} banner={banner} />
}

export function SupabaseForgotPasswordForm() {
  return (
    <Suspense fallback={<ForgotPasswordForm />}>
      <ForgotPasswordWithParams />
    </Suspense>
  )
}

export function SupabaseUpdatePasswordForm() {
  const router = useRouter()
  const [sessionState, setSessionState] = useState<"checking" | "ready" | "missing">("checking")

  useEffect(() => {
    let active = true
    const supabase = createClient()

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || session?.user) {
        setSessionState("ready")
      }
    })

    const hasHashTokens =
      typeof window !== "undefined" &&
      (window.location.hash.includes("access_token=") || window.location.hash.includes("type=recovery"))

    async function checkSession() {
      // Allow browser client a tick to parse hash tokens if present
      if (hasHashTokens) {
        await new Promise((resolve) => setTimeout(resolve, 150))
      }
      const { data, error } = await supabase.auth.getUser()
      if (!active) return
      setSessionState(!error && data.user ? "ready" : "missing")
    }

    void checkSession()

    return () => {
      active = false
      subscription.subscription.unsubscribe()
    }
  }, [])

  async function handleUpdatePassword(values: AuthValues) {
    const password = asString(values.password)
    const confirmPassword = asString(values.confirmPassword)

    const supabase = createClient()
    await updateRecoveredPassword(supabase.auth, password, confirmPassword)

    router.replace("/login?message=password_updated")
    router.refresh()
  }

  if (sessionState === "checking") {
    return (
      <AuthCard
        eyebrow="SECURE YOUR ACCOUNT"
        title="Verifying reset session"
        description="Please wait while we verify your password recovery link."
      >
        <p className="auth-feedback" role="status" aria-live="polite">
          Checking your recovery session…
        </p>
      </AuthCard>
    )
  }

  if (sessionState === "missing") {
    return (
      <AuthCard
        eyebrow="SECURE YOUR ACCOUNT"
        title="Reset link expired"
        description="Your password reset session is missing or has expired. Request a fresh link to continue."
      >
        <p className="auth-feedback error" role="status" aria-live="polite">
          Your password reset link is invalid or has expired. Please request a new reset link.
        </p>
        <div className="auth-switch" style={{ marginTop: "16px" }}>
          <Link href="/forgot-password">Request a new reset link</Link>
        </div>
        <div className="auth-switch">
          <Link href="/login" className="auth-back-to-login">← Back to sign in</Link>
        </div>
      </AuthCard>
    )
  }

  return <UpdatePasswordForm onSubmit={handleUpdatePassword} />
}
