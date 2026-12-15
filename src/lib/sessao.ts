import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { Empresa, Profile } from '@/lib/types'

export interface Sessao {
  userId: string
  email: string | null
  profile: Profile
  empresa: Empresa
  gestor: boolean
}

/**
 * Usuário logado + perfil + empresa. Uma consulta por request (cache).
 * Devolve null sem login ou sem perfil ativo.
 */
export const getSessao = cache(async (): Promise<Sessao | null> => {
  const supabase = await createClient()
  // valida o JWT localmente (ES256); o banco ainda confere tudo pela RLS
  const { data: auth } = await supabase.auth.getClaims()
  const claims = auth?.claims
  if (!claims?.sub) return null

  const { data } = await supabase
    .from('profiles')
    .select('id, empresa_id, nome, papel, ativo, praca_padrao_id, pracas_permitidas, pode_multas, ve_plantao, empresa:empresas(id, nome, slug, config, ativo)')
    .eq('id', claims.sub)
    .maybeSingle<Profile & { empresa: Empresa | null }>()
  if (!data || !data.ativo || !data.empresa) return null
  const { empresa, ...profile } = data

  return {
    userId: claims.sub,
    email: (claims.email as string | undefined) ?? null,
    profile,
    empresa,
    gestor: profile.papel === 'master',
  }
})

export class NaoAutorizado extends Error {
  constructor(msg = 'Faça login novamente.') {
    super(msg)
  }
}

/** Para server actions: garante login (e opcionalmente papel de gestor). */
export async function exigeSessao(opcoes: { gestor?: boolean } = {}): Promise<Sessao> {
  const s = await getSessao()
  if (!s) throw new NaoAutorizado()
  if (opcoes.gestor && !s.gestor) throw new NaoAutorizado('Só gestor pode fazer isso.')
  return s
}
