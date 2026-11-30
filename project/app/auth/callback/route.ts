import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import {
  executeAuthCallback,
  hasPkceVerifierCookie,
  resolveAuthCallbackAction,
  type AuthCallbackDiagnostic,
} from "@/lib/supabase/password-recovery"

function logCallbackDiagnostic(event: AuthCallbackDiagnostic) {
  const payload = {
    event: "auth_callback",
    actionKind: event.actionKind,
    hasCode: event.hasCode,
    hasPkceVerifier: event.hasPkceVerifier,
    exchangeSucceeded: event.exchangeSucceeded,
    errorMessage: event.errorMessage,
    errorStatus: event.errorStatus,
    getUserSucceeded: event.getUserSucceeded,
    redirectTo: event.redirectTo,
  }
  if (event.exchangeSucceeded === false || event.actionKind === "redirect_error") {
    console.warn("[auth/callback]", JSON.stringify(payload))
  } else {
    console.info("[auth/callback]", JSON.stringify(payload))
  }
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const requestCookies = request.cookies.getAll()
  const hasPkceVerifier = hasPkceVerifierCookie(requestCookies)

  const action = resolveAuthCallbackAction({
    code: searchParams.get("code"),
    tokenHash: searchParams.get("token_hash"),
    type: searchParams.get("type"),
    next: searchParams.get("next"),
    error: searchParams.get("error"),
    errorCode: searchParams.get("error_code"),
  })

  if (action.kind === "redirect_error") {
    logCallbackDiagnostic({
      actionKind: action.kind,
      hasCode: Boolean(searchParams.get("code")),
      hasPkceVerifier,
      exchangeSucceeded: null,
      errorMessage: searchParams.get("error_code") ?? searchParams.get("error"),
      errorStatus: null,
      getUserSucceeded: null,
      redirectTo: action.targetPath,
    })
    return NextResponse.redirect(`${origin}${action.targetPath}`)
  }

  let response = NextResponse.redirect(`${origin}${action.targetPath}`)

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return requestCookies
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options)
          })
        },
      },
    },
  )

  function retargetResponse(targetPath: string) {
    const newResponse = NextResponse.redirect(`${origin}${targetPath}`)
    response.cookies.getAll().forEach((cookie) => {
      newResponse.cookies.set(cookie.name, cookie.value, cookie)
    })
    response = newResponse
  }

  await executeAuthCallback({
    action,
    authClient: supabase.auth,
    onRetarget: retargetResponse,
    hasPkceVerifier,
    onDiagnostic: logCallbackDiagnostic,
  })

  return response
}
