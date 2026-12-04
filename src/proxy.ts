import { NextResponse, type NextRequest } from 'next/server';
import { CHALLENGE_COOKIE, SESSION_COOKIE, tokenExpired } from '@/lib/session';

// Optimistic gate: bounce visitors without a session cookie (or with a visibly expired token) to
// the sign-in page (the sign-in and invite pages themselves are open). It can't verify the token; pages and server actions ask the backend
// themselves (src/server/auth.ts), so this is only a fast first check.
export function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const expired = !!token && tokenExpired(token);
  const { pathname, search } = request.nextUrl;
  const onSignIn = pathname === '/sign-in';
  // Staff invite links (/invite/{token}, /invite?token=) are opened before the person has an account.
  const isPublic = onSignIn || pathname === '/invite' || pathname.startsWith('/invite/');

  let response: NextResponse;
  if ((!token || expired) && !isPublic) {
    const url = new URL('/sign-in', request.url);
    if (pathname !== '/' || search) url.searchParams.set('next', pathname + search);
    if (expired) url.searchParams.set('expired', '1');
    response = NextResponse.redirect(url);
  } else {
    // Signed-in admins on /sign-in are sent home by the page itself, after the backend confirms the token.
    response = NextResponse.next();
  }
  if (expired) response.cookies.delete(SESSION_COOKIE);
  if (!onSignIn && request.cookies.has(CHALLENGE_COOKIE)) response.cookies.delete(CHALLENGE_COOKIE);

  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'same-origin');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|brand/|favicon.ico).*)'],
};
