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
  // zonas e chamados agrupados (por zona/situação) em paralelo, numa consulta cada
  const [{ data: zonas }, grupos] = await Promise.all([
    sb.from('regioes').select('id, nome, ordem').eq('praca_id', f.praca_id).order('ordem'),
    sb.rpc('resumo_zonas', { p_praca: f.praca_id, p_marca: f.marca_id ?? null, p_inicio: f.inicio ?? null, p_fim: f.fim ?? null }),
  ])
  if (!zonas?.length) return null
  if (grupos.error) throw new Error(grupos.error.message)

  const vazio = (): Record<SituacaoChamado, number> => ({ chamado: 0, orcamento: 0, agendado: 0, aprovado: 0, recusado: 0, terceirizado: 0 })
  const linhas = new Map<string | null, LinhaZona>()
  for (const z of zonas) linhas.set(z.id as string, { regiao_id: z.id as string, nome: z.nome as string, total: 0, por: vazio(), faturado: 0 })
  const sem: LinhaZona = { regiao_id: null, nome: 'Sem zona', total: 0, por: vazio(), faturado: 0 }

  type Grupo = { regiao_id: string | null; status: StatusChamado; tem_motivo: boolean; qtd: number | string; faturado: number | string }
  for (const g of (grupos.data ?? []) as Grupo[]) {
    const n = Number(g.qtd)
    const l = (g.regiao_id && linhas.get(g.regiao_id)) || sem
    l.total += n
    l.por[situacaoDe({ status: g.status, motivo_id: g.tem_motivo ? 'sim' : null })] += n
    l.faturado += Number(g.faturado) || 0
  }
  const out = [...linhas.values()]
  if (sem.total) out.push(sem)
  return out
}
