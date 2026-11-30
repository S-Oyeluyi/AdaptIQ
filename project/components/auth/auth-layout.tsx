import Link from "next/link"
import { ArrowUpRight, BookOpenCheck, BrainCircuit, Sparkles } from "lucide-react"
import { Logo } from "@/components/landing/logo"

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-shell">
      <div className="auth-ambient auth-ambient-one" aria-hidden="true" />
      <div className="auth-ambient auth-ambient-two" aria-hidden="true" />
      <header className="auth-header">
        <Link href="/" aria-label="AdaptIQ home" className="auth-brand-link"><Logo /></Link>
        <Link href="/" className="auth-back-link">Back to AdaptIQ <ArrowUpRight aria-hidden="true" /></Link>
      </header>
      <div className="auth-main">
        <section className="auth-story" aria-label="About AdaptIQ">
          <div className="auth-story-content">
            <span className="auth-kicker"><Sparkles aria-hidden="true" /> LEARNING, IN SYNC WITH YOU</span>
            <h1>A smarter way<br />to <span>move forward.</span></h1>
            <p>Your learning journey, shaped around how you think. Pick up where you left off and make every study session count.</p>
            <div className="auth-proof-card">
              <div className="auth-proof-icon"><BrainCircuit aria-hidden="true" /></div>
              <div><strong>Built around your mind</strong><span>Personalized learning that adapts as you grow.</span></div>
              <BookOpenCheck className="auth-proof-check" aria-hidden="true" />
            </div>
          </div>
          <div className="auth-story-foot"><span className="auth-signal" /> YOUR NEXT BREAKTHROUGH STARTS HERE</div>
        </section>
        <section className="auth-form-side">{children}</section>
      </div>
      <footer className="auth-footer"><span>© {new Date().getFullYear()} AdaptIQ</span><span>Designed for the way you learn.</span></footer>
    </main>
  )
}

export function AuthCard({ eyebrow, title, description, children, size = "default" }: { eyebrow: string; title: string; description?: string; children: React.ReactNode; size?: "default" | "wide" }) {
  return (
    <div className={`auth-card ${size === "wide" ? "auth-card-wide" : ""}`}>
      <div className="auth-card-top"><span className="auth-card-eyebrow">{eyebrow}</span><span className="auth-card-step"><span /> SECURE ACCESS</span></div>
      <h2>{title}</h2>
      {description && <p className="auth-card-description">{description}</p>}
      {children}
    </div>
  )
}
