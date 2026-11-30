import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { resolveAuthCallbackAction } from "@/lib/supabase/password-recovery"

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const action = resolveAuthCallbackAction({
    code: searchParams.get("code"),
    tokenHash: searchParams.get("token_hash"),
    type: searchParams.get("type"),
    next: searchParams.get("next"),
    error: searchParams.get("error"),
    errorCode: searchParams.get("error_code"),
  })

  if (action.kind === "redirect_error") {
    return NextResponse.redirect(`${origin}${action.targetPath}`)
  }

  let response = NextResponse.redirect(`${origin}${action.targetPath}`)

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options)
          })
        },
      },
    },
  )

  const redirectError = (targetPath: string) => NextResponse.redirect(`${origin}${targetPath}`)

  if (action.kind === "exchange_code") {
    const { error } = await supabase.auth.exchangeCodeForSession(action.code)
    if (error) {
      return redirectError(
        action.targetPath === "/update-password"
          ? "/forgot-password?error=otp_expired"
          : "/login?error=auth_callback_failed",
      )
    }

    if (action.targetPath.startsWith("/login")) {
      await supabase.auth.signOut()
    }

    return response
  }

  const { error } = await supabase.auth.verifyOtp({
    token_hash: action.tokenHash,
    type: action.otpType,
  })

  if (error) {
    return redirectError(
      action.otpType === "recovery" || action.targetPath === "/update-password"
        ? "/forgot-password?error=otp_expired"
        : "/login?error=auth_callback_failed",
    )
  }

  if (action.targetPath.startsWith("/login")) {
    await supabase.auth.signOut()
  }

  return response
}
