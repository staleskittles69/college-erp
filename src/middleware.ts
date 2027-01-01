import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifyToken } from "@/lib/jwt";
import {
  AUTH_COOKIE,
  CHANGE_PASSWORD_PATH,
  PASSWORD_CHANGE_ALLOWED_APIS,
  ROLES,
  Role,
} from "@/lib/authConfig";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

interface TokenClaims {
  userId: string;
  role: Role;
  mustChangePassword: boolean;
}

// Each role's portal. A path belongs to a portal when it is the base or sits under it.
const PORTAL_HOME: Record<Role, string> = { admin: "/admin", teacher: "/teachers", student: "/student", parent: "/parents", accountant: "/accounts" };

const PUBLIC_APIS = ["/api/auth/login", "/api/auth/forgot-password", "/api/auth/reset-password"];

function dashboardHome(role: Role): string {
  return PORTAL_HOME[role];
}

function portalOf(pathname: string): Role | null {
  for (const role of ROLES) {
    const home = PORTAL_HOME[role];
    if (pathname === home || pathname.startsWith(`${home}/`)) return role;
  }
  return null;
}

// Middleware runs on the Edge, where the database isn't available, so this only checks
// the token's signature/expiry. Every API route additionally checks the session in the
// database via getAuth(), which is what makes logout and password changes take effect.
// Switched-off modules are refused by route() and hidden by PortalFrame for the same reason.
async function verifyTokenEdge(token: string): Promise<TokenClaims | null> {
  const claims = await verifyToken(token);
  return claims ? { userId: claims.userId, role: claims.role, mustChangePassword: claims.pwc === true } : null;
}

async function readToken(request: NextRequest): Promise<TokenClaims | null> {
  const token = request.cookies.get(AUTH_COOKIE)?.value;
  return token ? verifyTokenEdge(token) : null;
}

// Blocks other websites from making a logged-in user's browser change things here
// (cross-site request forgery). Browsers always send Origin on these requests.
function isCrossSiteWrite(request: NextRequest): boolean {
  if (!STATE_CHANGING_METHODS.has(request.method)) return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (origin === "null") return true;
  try {
    return new URL(origin).host !== request.headers.get("host");
  } catch {
    return true;
  }
}

function protectPortal(claims: TokenClaims | null, request: NextRequest, role: Role) {
  if (!claims) return NextResponse.redirect(new URL("/login", request.url));
  if (claims.mustChangePassword) return NextResponse.redirect(new URL(CHANGE_PASSWORD_PATH, request.url));
  if (claims.role !== role) return NextResponse.redirect(new URL(dashboardHome(claims.role), request.url));
  return NextResponse.next();
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/_next")) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/") && isCrossSiteWrite(request)) {
    return NextResponse.json({ error: "Cross-site request blocked" }, { status: 403 });
  }

  if (PUBLIC_APIS.includes(pathname)) {
    return NextResponse.next();
  }

  // The control panel has no user login here. platformRoute() checks its signature instead.
  if (pathname.startsWith("/api/platform/")) {
    return NextResponse.next();
  }

  // Redirect logged-in users away from root only; /login always stays accessible so users can switch accounts
  if (pathname === "/") {
    const claims = await readToken(request);
    if (claims) {
      const target = claims.mustChangePassword ? CHANGE_PASSWORD_PATH : dashboardHome(claims.role);
      return NextResponse.redirect(new URL(target, request.url));
    }
    return NextResponse.next();
  }

  if (pathname === CHANGE_PASSWORD_PATH) {
    const claims = await readToken(request);
    if (!claims) return NextResponse.redirect(new URL("/login", request.url));
    if (!claims.mustChangePassword) return NextResponse.redirect(new URL(dashboardHome(claims.role), request.url));
    return NextResponse.next();
  }

  // Each portal is for its own role only.
  const portal = portalOf(pathname);
  if (portal) return protectPortal(await readToken(request), request, portal);

  // Protect all /api routes (except the public ones, handled above)
  if (pathname.startsWith("/api/")) {
    const authHeader = request.headers.get("authorization");
    const token =
      request.cookies.get(AUTH_COOKIE)?.value ??
      (authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined);
    const claims = token ? await verifyTokenEdge(token) : null;
    if (!claims) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (claims.mustChangePassword && !PASSWORD_CHANGE_ALLOWED_APIS.includes(pathname)) {
      return NextResponse.json(
        { error: "You must change your password first", mustChangePassword: true },
        { status: 403 }
      );
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/change-password", "/admin/:path*", "/student/:path*", "/teachers/:path*", "/parents/:path*", "/accounts/:path*", "/api/:path*"],
};
