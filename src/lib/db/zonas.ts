import type { SupabaseClient } from '@supabase/supabase-js'
import { situacaoDe, type SituacaoChamado } from '@/lib/domain/situacao'
import type { StatusChamado } from '@/lib/types'

/**
 * Chamados por zona (só praças com zonas — hoje o Rio: Sul, Norte, Oeste,
 * Baixada). Organização interna da equipe do Rio: quantos chamados de cada
 * zona e como terminaram, no período, e quanto as OS da zona faturaram.
 */
export interface LinhaZona {
  regiao_id: string | null
  nome: string
  total: number
  por: Record<SituacaoChamado, number>
  faturado: number
}

export async function resumoPorZona(
  sb: SupabaseClient,
  f: { praca_id: string; marca_id?: string | null; inicio?: string | null; fim?: string | null },
): Promise<LinhaZona[] | null> {
  const { data: zonas } = await sb.from('regioes').select('id, nome, ordem').eq('praca_id', f.praca_id).order('ordem')
  if (!zonas?.length) return null

  let q = sb.from('chamados').select('id, regiao_id, status, motivo_id').eq('praca_id', f.praca_id).is('excluido_em', null)
  if (f.marca_id) q = q.eq('marca_id', f.marca_id)
  if (f.inicio) q = q.gte('data_contato', f.inicio)
  if (f.fim) q = q.lte('data_contato', f.fim)
  const { data: chamados, error } = await q.limit(20000)
  if (error) throw new Error(error.message)

  const ids = (chamados ?? []).filter((c) => c.status === 'executado').map((c) => c.id as string)
  const faturadoPorChamado = new Map<string, number>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data: os } = await sb.from('ordens_servico').select('chamado_id, total').in('chamado_id', ids.slice(i, i + 300))
    for (const o of os ?? []) faturadoPorChamado.set(o.chamado_id as string, Number(o.total) || 0)
  }

  const vazio = (): Record<SituacaoChamado, number> => ({ chamado: 0, orcamento: 0, agendado: 0, aprovado: 0, recusado: 0, terceirizado: 0 })
  const linhas = new Map<string | null, LinhaZona>()
  for (const z of zonas) linhas.set(z.id as string, { regiao_id: z.id as string, nome: z.nome as string, total: 0, por: vazio(), faturado: 0 })
  const sem: LinhaZona = { regiao_id: null, nome: 'Sem zona', total: 0, por: vazio(), faturado: 0 }

  for (const c of chamados ?? []) {
    const l = linhas.get(c.regiao_id as string) ?? sem
    l.total++
    l.por[situacaoDe({ status: c.status as StatusChamado, motivo_id: c.motivo_id as string | null })]++
    l.faturado += faturadoPorChamado.get(c.id as string) ?? 0
  }
  const out = [...linhas.values()]
  if (sem.total) out.push(sem)
  return out
}
