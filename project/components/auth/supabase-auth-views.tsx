"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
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
          {callbackError === "otp_expired"
            ? "That authentication link has expired. Please sign in or request a new link."
            : callbackError === "auth_callback_failed"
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

function ForgotPasswordWithParams() {
  const searchParams = useSearchParams()
  const callbackError = searchParams.get("error")

  async function handleForgotPassword(values: AuthValues) {
    const email = asTrimmedString(values.email)
    const supabase = createClient()
    await requestPasswordResetEmail(supabase.auth, email, window.location.origin)
  }

  return (
    <>
      {callbackError && (
        <p className="auth-feedback error" role="status" aria-live="polite" style={{ marginBottom: "12px" }}>
          {callbackError === "otp_expired"
            ? "Your password reset link has expired or was already used. Request a new reset link below."
            : "We couldn’t verify your password reset link. Please request a new reset link below."}
        </p>
      )}
      <ForgotPasswordForm onSubmit={handleForgotPassword} />
    </>
  )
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

    supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return
      setSessionState(!error && data.user ? "ready" : "missing")
    })

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (event === "PASSWORD_RECOVERY" || session?.user) {
        setSessionState("ready")
      }
    })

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

    router.replace("/dashboard")
    router.refresh()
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
