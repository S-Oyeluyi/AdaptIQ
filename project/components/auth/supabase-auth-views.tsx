"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { Suspense } from "react"
import {
  ForgotPasswordForm,
  LoginForm,
  SignupForm,
  UpdatePasswordForm,
  type AuthValues,
} from "@/components/auth/auth-forms"
import { createClient } from "@/lib/supabase/client"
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

export function SupabaseForgotPasswordForm() {
  async function handleForgotPassword(values: AuthValues) {
    const email = asTrimmedString(values.email)
    if (!email) {
      throw new Error("Please enter your email address.")
    }

    const supabase = createClient()
    const redirectTo = `${window.location.origin}/auth/callback?next=/update-password`
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
    })

    if (error) {
      throw new Error(error.message)
    }
  }

  return <ForgotPasswordForm onSubmit={handleForgotPassword} />
}

export function SupabaseUpdatePasswordForm() {
  const router = useRouter()

  async function handleUpdatePassword(values: AuthValues) {
    const password = asString(values.password)
    const confirmPassword = asString(values.confirmPassword)

    if (password.length < 8) {
      throw new Error("Password must be at least 8 characters long.")
    }
    if (password !== confirmPassword) {
      throw new Error("Passwords don’t match. Make sure both password fields are identical.")
    }

    const supabase = createClient()
    const { data: userData, error: userError } = await supabase.auth.getUser()

    if (userError || !userData.user) {
      throw new Error(
        "Your password reset session is missing or expired. Please request a new reset link.",
      )
    }

    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      throw new Error(error.message)
    }

    router.replace("/dashboard")
    router.refresh()
  }

  return <UpdatePasswordForm onSubmit={handleUpdatePassword} />
}
