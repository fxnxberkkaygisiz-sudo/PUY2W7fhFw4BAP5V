import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type CookieToSet = { name: string; value: string; options: CookieOptions };

// Her istekte Supabase oturumunu tazeler ve korumalı yolları korur.
// Dayanıklı: ortam değişkeni eksikse ya da Supabase geçici hata verirse
// isteği geçirir (sayfa kendi içinde de auth kontrolü yapar), böylece
// "Routing Middleware temporarily failed" ile tüm site kilitlenmez.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Env yoksa middleware'i atla (sayfa katmanı yine de korur)
  if (!url || !key) return response;

  try {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    });

    // getUser() oturumu tazeler; getSession() yerine getUser kullanılmalı (güvenli).
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const path = request.nextUrl.pathname;
    const isAuthRoute = path === "/login";
    const isPublic =
      isAuthRoute ||
      path.startsWith("/api/webhooks") || // gelen e-posta webhook'u herkese açık (imzayla doğrulanır)
      path.startsWith("/_next") ||
      path.startsWith("/favicon");

    // Giriş yapmamış kullanıcı korumalı yola giderse login'e
    if (!user && !isPublic) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/login";
      redirectUrl.searchParams.set("next", path);
      return NextResponse.redirect(redirectUrl);
    }

    // Giriş yapmış kullanıcı login sayfasına giderse ana ekrana
    if (user && isAuthRoute) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = "/";
      redirectUrl.search = "";
      return NextResponse.redirect(redirectUrl);
    }

    return response;
  } catch {
    // Supabase geçici hatası: isteği geçir, sayfa katmanı korur
    return response;
  }
}
