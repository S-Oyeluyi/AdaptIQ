import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import {
  executeAuthCallback,
  resolveAuthCallbackAction,
} from "@/lib/supabase/password-recovery"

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
  })

  return response
}
