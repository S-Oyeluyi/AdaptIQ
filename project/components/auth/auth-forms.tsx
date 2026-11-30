"use client"

import { useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
import { ArrowRight, Check, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, UserRound } from "lucide-react"
import { AuthCard } from "@/components/auth/auth-layout"

export type AuthValues = Record<string, string | boolean>
export type AuthSubmitHandler = (values: AuthValues) => void | Promise<void>

type FieldProps = { id: string; label: string; type?: string; placeholder?: string; autoComplete?: string; inputMode?: "text" | "email" | "numeric"; maxLength?: number; value: string; onChange: (value: string) => void; icon?: ReactNode; required?: boolean }

export function AuthInput({ id, label, type = "text", placeholder, autoComplete, inputMode, maxLength, value, onChange, icon, required = true }: FieldProps) {
  return <div className="auth-field"><label htmlFor={id}>{label}</label><div className="auth-input-wrap">{icon && <span className="auth-input-icon" aria-hidden="true">{icon}</span>}<input id={id} name={id} type={type} placeholder={placeholder} autoComplete={autoComplete} inputMode={inputMode} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} required={required} /></div></div>
}

export function PasswordInput(props: Omit<FieldProps, "type" | "icon"> & { ariaInvalid?: boolean; ariaDescribedBy?: string }) {
  const [visible, setVisible] = useState(false)
  return <div className="auth-field"><label htmlFor={props.id}>{props.label}</label><div className="auth-input-wrap"><span className="auth-input-icon" aria-hidden="true"><LockKeyhole /></span><input id={props.id} name={props.id} type={visible ? "text" : "password"} placeholder={props.placeholder ?? "At least 8 characters"} autoComplete={props.autoComplete} value={props.value} onChange={(event) => props.onChange(event.target.value)} required={props.required ?? true} aria-invalid={props.ariaInvalid || undefined} aria-describedby={props.ariaDescribedBy} /><button type="button" className="auth-password-toggle" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible}>{visible ? <EyeOff /> : <Eye />}</button></div></div>
}

export function AuthButton({ children, loading = false }: { children: ReactNode; loading?: boolean }) {
  return <button className="auth-submit" type="submit" disabled={loading}>{loading ? <><LoaderCircle className="auth-spinner" aria-hidden="true" /> Please wait…</> : <>{children}<ArrowRight aria-hidden="true" /></>}</button>
}

function useAuthSubmit(onSubmit?: AuthSubmitHandler) {
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null)
  async function submit(event: FormEvent<HTMLFormElement>, values: AuthValues, successMessage?: string) {
    event.preventDefault()
    setNotice(null)
    if (!onSubmit) {
      setNotice({ kind: "error", text: "Authentication isn’t connected yet. Connect your existing handler to enable this form." })
      return
    }
    setLoading(true)
    try {
      await onSubmit(values)
      if (successMessage) setNotice({ kind: "success", text: successMessage })
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : "We couldn’t complete that request. Please try again."
      setNotice({ kind: "error", text: message })
    } finally {
      setLoading(false)
    }
  }
  const feedback = notice && <p className={`auth-feedback ${notice.kind}`} role="status" aria-live="polite">{notice.kind === "success" && <Check aria-hidden="true" />}{notice.text}</p>
  return { loading, notice, submit, feedback, clearNotice: () => setNotice(null) }
}

export function PasswordStrength({ password }: { password: string }) {
  const checks = [password.length >= 8, /[A-Z]/.test(password) && /[a-z]/.test(password), /\d/.test(password) || /[^A-Za-z0-9]/.test(password)]
  const score = checks.filter(Boolean).length
  const label = score < 2 ? "Add length and variety" : score === 2 ? "Getting stronger" : "Strong password"
  return <div className="auth-strength" aria-live="polite"><div className="auth-strength-bars" aria-label={`Password strength: ${score} of 3`}><span data-active={score >= 1} /><span data-active={score >= 2} /><span data-active={score >= 3} /></div><span>{password ? label : "Use 8+ characters"}</span></div>
}

export function LoginForm({ onSubmit, banner }: { onSubmit?: AuthSubmitHandler; banner?: ReactNode }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [remember, setRemember] = useState(false)
  const form = useAuthSubmit(onSubmit)
  return <AuthCard eyebrow="YOUR LEARNING SPACE" title="Welcome back" description="Sign in to continue your learning journey.">
    {banner}
    <form className="auth-form" onSubmit={(event) => form.submit(event, { email, password, remember })} noValidate={false}>
      <AuthInput id="email" label="Email address" type="email" placeholder="you@university.edu" autoComplete="email" value={email} onChange={setEmail} icon={<Mail />} />
      <div className="auth-field-group"><PasswordInput id="password" label="Password" autoComplete="current-password" value={password} onChange={setPassword} /><div className="auth-inline-options"><label className="auth-check-label"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span className="auth-checkbox"><Check /></span>Remember me</label><Link href="/forgot-password" className="auth-text-link">Forgot password?</Link></div></div>
      {form.feedback}<AuthButton loading={form.loading}>Sign in</AuthButton>
    </form>
    <div className="auth-switch">New to AdaptIQ? <Link href="/signup">Create an account <ArrowRight /></Link></div>
  </AuthCard>
}

export function SignupForm({ onSubmit }: { onSubmit?: AuthSubmitHandler }) {
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [confirm, setConfirm] = useState(""); const [terms, setTerms] = useState(false)
  const passwordsMismatch = Boolean(password && confirm && password !== confirm)
  const form = useAuthSubmit(onSubmit)
  function submit(event: FormEvent<HTMLFormElement>) {
    if (passwordsMismatch) { event.preventDefault(); form.clearNotice(); return }
    void form.submit(event, { name, email, password, confirmPassword: confirm, terms }, "Your account request was received. Check your email to verify your address.")
  }
  return <AuthCard eyebrow="START YOUR JOURNEY" title="Create your account" description="A more personal way to learn starts here." size="wide">
    <form className="auth-form" onSubmit={submit}>
      <AuthInput id="full-name" label="Full name" placeholder="Alex Morgan" autoComplete="name" value={name} onChange={setName} icon={<UserRound />} />
      <AuthInput id="email" label="Email address" type="email" placeholder="you@university.edu" autoComplete="email" value={email} onChange={setEmail} icon={<Mail />} />
      <PasswordInput id="password" label="Password" autoComplete="new-password" value={password} onChange={setPassword} /><PasswordStrength password={password} />
      <PasswordInput id="confirm-password" label="Confirm password" placeholder="Re-enter your password" autoComplete="new-password" value={confirm} onChange={setConfirm} ariaInvalid={passwordsMismatch} ariaDescribedBy={passwordsMismatch ? "signup-password-mismatch" : undefined} />
      {passwordsMismatch && <p id="signup-password-mismatch" className="auth-field-error" role="alert">Passwords don’t match. Make sure both password fields are identical.</p>}
      <label className="auth-check-label auth-terms"><input type="checkbox" checked={terms} onChange={(event) => setTerms(event.target.checked)} required /><span className="auth-checkbox"><Check /></span><span>I agree to the Terms of Service and Privacy Policy.</span></label>
      {form.feedback}<AuthButton loading={form.loading}>Create account</AuthButton>
    </form>
    <div className="auth-switch">Already have an account? <Link href="/login">Sign in <ArrowRight /></Link></div>
  </AuthCard>
}

export function ForgotPasswordForm({ onSubmit, banner }: { onSubmit?: AuthSubmitHandler; banner?: ReactNode }) {
  const [email, setEmail] = useState(""); const form = useAuthSubmit(onSubmit)
  return <AuthCard eyebrow="ACCOUNT RECOVERY" title="Forgot your password?" description="It happens. Enter the email linked to your account and we’ll send you a reset link.">
    {banner}
    <form className="auth-form" onSubmit={(event) => form.submit(event, { email }, "If an account exists for that email, a password reset link is on its way.")}><AuthInput id="email" label="Email address" type="email" placeholder="you@university.edu" autoComplete="email" value={email} onChange={setEmail} icon={<Mail />} />{form.feedback}<AuthButton loading={form.loading}>Send reset link</AuthButton></form>
    <div className="auth-switch"><Link href="/login" className="auth-back-to-login">← Back to sign in</Link></div>
  </AuthCard>
}

export function UpdatePasswordForm({ onSubmit }: { onSubmit?: AuthSubmitHandler }) {
  const [password, setPassword] = useState(""); const [confirm, setConfirm] = useState("")
  const passwordsMismatch = Boolean(password && confirm && password !== confirm)
  const form = useAuthSubmit(onSubmit)
  function submit(event: FormEvent<HTMLFormElement>) {
    if (passwordsMismatch) { event.preventDefault(); form.clearNotice(); return }
    void form.submit(event, { password, confirmPassword: confirm }, "Your password has been updated.")
  }
  return <AuthCard eyebrow="SECURE YOUR ACCOUNT" title="Create a new password" description="Choose a strong password you haven’t used before.">
    <form className="auth-form" onSubmit={submit}><PasswordInput id="password" label="New password" autoComplete="new-password" value={password} onChange={setPassword} /><PasswordStrength password={password} /><PasswordInput id="confirm-password" label="Confirm new password" placeholder="Re-enter your password" autoComplete="new-password" value={confirm} onChange={setConfirm} ariaInvalid={passwordsMismatch} ariaDescribedBy={passwordsMismatch ? "update-password-mismatch" : undefined} />{passwordsMismatch && <p id="update-password-mismatch" className="auth-field-error" role="alert">Passwords don’t match. Make sure both password fields are identical.</p>}{form.feedback}<AuthButton loading={form.loading}>Update password</AuthButton></form>
    <div className="auth-switch"><Link href="/login" className="auth-back-to-login">← Back to sign in</Link></div>
  </AuthCard>
}
