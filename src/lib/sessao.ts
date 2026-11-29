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
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, empresa_id, nome, papel, ativo')
    .eq('id', user.id)
    .maybeSingle<Profile>()
  if (!profile || !profile.ativo) return null

  const { data: empresa } = await supabase
    .from('empresas')
    .select('id, nome, slug, config, ativo')
    .eq('id', profile.empresa_id)
    .single<Empresa>()
  if (!empresa) return null

  return {
    userId: user.id,
    email: user.email ?? null,
    profile,
    empresa,
    gestor: profile.papel === 'gestor' || profile.papel === 'admin',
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
