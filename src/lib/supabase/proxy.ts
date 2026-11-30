import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { SUPABASE_URL, SUPABASE_ANON_KEY, isSupabaseConfigured } from './config'

// /preview: telas com dados fictícios, só existe em desenvolvimento (a página dá 404 em produção)
const PUBLIC_PATHS = process.env.NODE_ENV === 'production' ? ['/login', '/assinar/'] : ['/login', '/assinar/', '/preview']

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  // Supabase ainda não foi configurado (sem projeto criado / .env.local
  // vazio) — deixa passar sem exigir login, já que não há sessão real
  // possível ainda. Cada página trata a ausência de dados por conta própria.
  if (!isSupabaseConfigured) {
    return response
  }

  const supabase = createServerClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // getClaims valida o JWT localmente (chave ES256 pública, em cache) e só
  // vai ao Supabase quando precisa renovar a sessão — bem mais rápido que getUser.
  const { data } = await supabase.auth.getClaims()
  const user = data?.claims?.sub ? { id: data.claims.sub } : null

  const isPublicPath = PUBLIC_PATHS.some((path) => request.nextUrl.pathname.startsWith(path))

  if (!user && !isPublicPath) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    return NextResponse.redirect(loginUrl)
  }

  // logado abrindo /assinar (ex.: técnico entrega o celular ao cliente) fica na página
  if (user && isPublicPath && !request.nextUrl.pathname.startsWith('/assinar')) {
    const dashboardUrl = request.nextUrl.clone()
    dashboardUrl.pathname = '/'
    return NextResponse.redirect(dashboardUrl)
  }

  return response
}
