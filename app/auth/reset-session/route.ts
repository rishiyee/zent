import { NextRequest, NextResponse } from "next/server"

export function GET(request: NextRequest) {
  const loginUrl = new URL("/login", request.url)
  const response = NextResponse.redirect(loginUrl)

  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-") || cookie.name === "zent-auth-method") {
      response.cookies.delete(cookie.name)
    }
  }

  return response
}
