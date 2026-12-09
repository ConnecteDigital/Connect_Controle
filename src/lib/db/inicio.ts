import type { SupabaseClient } from '@supabase/supabase-js'
import { somaDias, visitasPeriodo, type FiltroAgenda, type VisitaAgenda } from '@/lib/db/agenda'

/** Até que ponto, para trás, um chamado sem agenda ainda conta como "esperando agenda". */
export const DIAS_ESPERANDO_AGENDA = 7

/** O que a tela Início precisa do banco, cru (a montagem é pura, em app/(app)/inicio/montar.ts). */
export interface BrutosInicio {
  contatosHoje: number
  /** mesmo dia da semana passada */
  contatosSemanaPassada: number
  /** status "chamado" dos últimos DIAS_ESPERANDO_AGENDA dias */
  esperandoAgenda: number
  /** visitas de hoje e amanhã */
  visitas: VisitaAgenda[]
  /** OS executadas hoje: só o total de cada uma */
  osHoje: number[]
}

async function contaChamados(sb: SupabaseClient, f: FiltroAgenda, aplica: (q: ReturnType<typeof base>) => ReturnType<typeof base>) {
  const { count, error } = await aplica(base(sb, f))
  if (error) throw new Error(error.message)
  return count ?? 0
}

function base(sb: SupabaseClient, f: FiltroAgenda) {
  let q = sb.from('chamados').select('id', { count: 'exact', head: true }).is('excluido_em', null)
  if (f.praca_id) q = q.eq('praca_id', f.praca_id)
  if (f.marca_id) q = q.eq('marca_id', f.marca_id)
  return q
}

/** Faturado do dia = soma de ordens_servico.valor_empresa (terceirizado: só o que ficou pra empresa) com data_execucao = hoje (chamado não excluído). */
async function osDoDia(sb: SupabaseClient, f: FiltroAgenda, dia: string): Promise<number[]> {
  let q = sb
    .from('ordens_servico')
    .select('valor_empresa, chamado:chamados!inner(praca_id,marca_id,excluido_em)')
    .eq('data_execucao', dia)
    .is('chamado.excluido_em', null)
    .limit(5000)
  if (f.praca_id) q = q.eq('chamado.praca_id', f.praca_id)
  if (f.marca_id) q = q.eq('chamado.marca_id', f.marca_id)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return ((data ?? []) as { valor_empresa: number | string | null }[]).map((r) => Number(r.valor_empresa ?? 0))
}

export async function carregarInicio(sb: SupabaseClient, f: FiltroAgenda, hoje: string): Promise<BrutosInicio> {
  const [contatosHoje, contatosSemanaPassada, esperandoAgenda, visitas, osHoje] = await Promise.all([
    contaChamados(sb, f, (q) => q.eq('data_contato', hoje)),
    contaChamados(sb, f, (q) => q.eq('data_contato', somaDias(hoje, -7))),
    contaChamados(sb, f, (q) => q.eq('status', 'chamado').gte('data_contato', somaDias(hoje, 1 - DIAS_ESPERANDO_AGENDA))),
    visitasPeriodo(sb, f, hoje, somaDias(hoje, 1)),
    osDoDia(sb, f, hoje),
  ])
  return { contatosHoje, contatosSemanaPassada, esperandoAgenda, visitas, osHoje }
}
