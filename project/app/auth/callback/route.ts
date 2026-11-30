import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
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

  const supabase = await createClient()

  if (action.kind === "exchange_code") {
    const { error } = await supabase.auth.exchangeCodeForSession(action.code)
    if (!error) {
      return NextResponse.redirect(`${origin}${action.targetPath}`)
    }
    const fallbackErrorTarget =
      action.targetPath === "/update-password"
        ? "/forgot-password?error=otp_expired"
        : "/login?error=auth_callback_failed"
    return NextResponse.redirect(`${origin}${fallbackErrorTarget}`)
  }

  const { error } = await supabase.auth.verifyOtp({
    token_hash: action.tokenHash,
    type: action.otpType,
  })

  if (!error) {
    return NextResponse.redirect(`${origin}${action.targetPath}`)
  }

  const fallbackErrorTarget =
    action.otpType === "recovery" || action.targetPath === "/update-password"
      ? "/forgot-password?error=otp_expired"
      : "/login?error=auth_callback_failed"
  return NextResponse.redirect(`${origin}${fallbackErrorTarget}`)
}
