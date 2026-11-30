const DEFAULT_REDIRECT_PATH = "/dashboard"

/**
 * Validates that a redirect target is a safe internal relative path.
 * Prevents open-redirect attacks (e.g. //evil.com, /\evil.com, https://evil.com).
 */
export function sanitizeInternalRedirectPath(
  candidate: string | null | undefined,
  fallback: string = DEFAULT_REDIRECT_PATH,
): string {
  if (typeof candidate !== "string") return fallback

  const trimmed = candidate.trim()
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback
  }

  // Reject backslashes or control characters anywhere in the path
  if (trimmed.includes("\\") || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return fallback
  }

  try {
    const parsed = new URL(trimmed, "http://localhost")
    if (parsed.origin !== "http://localhost") {
      return fallback
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}
