import type { SupabaseClient } from '@supabase/supabase-js'
import type { Marca, Motivo, Praca, Problema, Regiao, Servico, Site, Tecnico } from '@/lib/types'

/** Tudo que a tela de chamado precisa para montar os seletores, numa ida só. */
export interface Cadastros {
  marcas: Marca[]
  /** praças em operação (seletor, novo chamado) */
  pracas: Praca[]
  /** inclui as inativas (bases antigas): só para histórico em painel e relatórios */
  pracasTodas: Praca[]
  sites: Site[]
  regioes: Regiao[]
  tecnicos: Tecnico[]
  problemas: Problema[]
  motivos: Motivo[]
  servicos: Servico[]
}

export async function carregarCadastros(sb: SupabaseClient): Promise<Cadastros> {
  const [marcas, pracas, sites, regioes, tecnicos, problemas, motivos, servicos] = await Promise.all([
    sb.from('marcas').select('*').eq('ativo', true).order('ordem'),
    sb.from('pracas').select('*').order('ordem'),
    sb.from('sites').select('*').eq('ativo', true),
    sb.from('regioes').select('*').order('ordem'),
    sb.from('tecnicos').select('*').eq('ativo', true).order('nome'),
    sb.from('problemas').select('*').eq('ativo', true).order('ordem'),
    sb.from('motivos').select('*').eq('ativo', true).order('ordem'),
    sb.from('servicos').select('*').eq('ativo', true).order('ordem'),
  ])
  for (const r of [marcas, pracas, sites, regioes, tecnicos, problemas, motivos, servicos]) {
    if (r.error) throw new Error(r.error.message)
  }
  return {
    marcas: marcas.data as Marca[],
    pracas: (pracas.data as Praca[]).filter((p) => p.ativo),
    pracasTodas: pracas.data as Praca[],
    // site de marca inativa (ex.: "Histórico" das importações) não vira linha de atendimento
    sites: (sites.data as Site[]).filter((s) => (marcas.data as Marca[]).some((m) => m.id === s.marca_id)),
    regioes: regioes.data as Regiao[],
    tecnicos: tecnicos.data as Tecnico[],
    problemas: problemas.data as Problema[],
    motivos: motivos.data as Motivo[],
    servicos: servicos.data as Servico[],
  }
}

/** O técnico atende essa praça? (praça dele, praças extras, ou sem praça = todas) */
export function atendePraca(t: { praca_id: string | null; pracas_extra?: string[] | null }, pracaId: string): boolean {
  return !t.praca_id || t.praca_id === pracaId || !!t.pracas_extra?.includes(pracaId)
}

/** Recorta praças e sites às praças liberadas do usuário (null = todas). */
export function cadastrosDoUsuario<T extends Pick<Cadastros, 'pracas' | 'sites'>>(c: T, permitidas: string[] | null | undefined): T {
  if (!permitidas?.length) return c
  return { ...c, pracas: c.pracas.filter((p) => permitidas.includes(p.id)), sites: c.sites.filter((s) => permitidas.includes(s.praca_id)) }
}

/** Sites (marcas) disponíveis numa praça, na ordem das marcas. */
export function marcasDaPraca(c: Pick<Cadastros, 'sites' | 'marcas'>, pracaId: string): Marca[] {
  const ids = new Set(c.sites.filter((s) => s.praca_id === pracaId).map((s) => s.marca_id))
  return c.marcas.filter((m) => ids.has(m.id))
}

/** Contexto válido? (praça existe e tem aquela marca) */
export function contextoValido(c: Pick<Cadastros, 'sites'>, pracaId: string, marcaId: string): boolean {
  return c.sites.some((s) => s.praca_id === pracaId && s.marca_id === marcaId)
}
