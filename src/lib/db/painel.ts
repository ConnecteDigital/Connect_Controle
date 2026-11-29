import type { SupabaseClient } from '@supabase/supabase-js'
import type { DimensaoRanking, LinhaRanking, ResumoPraca } from '@/lib/types'

export interface FiltroPainel {
  inicio: string
  fim: string
  praca_id?: string | null
  marca_id?: string | null
}

const num = (v: unknown) => Number(v ?? 0)

/** Um card por praça × marca (fórmulas no banco: public.resumo_pracas). */
export async function resumoPracas(sb: SupabaseClient, f: FiltroPainel): Promise<ResumoPraca[]> {
  const { data, error } = await sb.rpc('resumo_pracas', {
    p_inicio: f.inicio, p_fim: f.fim, p_praca: f.praca_id ?? null, p_marca: f.marca_id ?? null,
  })
  if (error) throw new Error(error.message)
  return (data as ResumoPraca[]).map((r) => ({
    ...r,
    chamados: num(r.chamados), em_chamado: num(r.em_chamado), orcamentos: num(r.orcamentos),
    agendados: num(r.agendados), no_local: num(r.no_local), executados: num(r.executados),
    terceirizados: num(r.terceirizados), cancelados: num(r.cancelados),
    receita_terceirizado: num(r.receita_terceirizado), faturado: num(r.faturado),
    recebido: num(r.recebido), a_receber: num(r.a_receber), os_qtd: num(r.os_qtd),
    ticket_medio: num(r.ticket_medio), taxa_conversao: num(r.taxa_conversao),
  }))
}

/** Soma os cards por praça (SOS + Rápido) para a visão consolidada. */
export function agrupaPorPraca(linhas: ResumoPraca[]): Array<ResumoPraca & { marcas: ResumoPraca[] }> {
  const mapa = new Map<string, ResumoPraca & { marcas: ResumoPraca[] }>()
  for (const l of linhas) {
    const atual = mapa.get(l.praca_id)
    if (!atual) {
      mapa.set(l.praca_id, { ...l, marca_id: '', marca: 'Todas', marcas: [l] })
      continue
    }
    atual.marcas.push(l)
    for (const k of ['chamados', 'em_chamado', 'orcamentos', 'agendados', 'no_local', 'executados', 'terceirizados',
      'cancelados', 'receita_terceirizado', 'faturado', 'recebido', 'a_receber', 'os_qtd'] as const) {
      atual[k] += l[k]
    }
  }
  return [...mapa.values()].map((p) => ({
    ...p,
    ticket_medio: p.os_qtd ? Math.round((p.faturado / p.os_qtd) * 100) / 100 : 0,
    taxa_conversao: p.chamados ? Math.round((1000 * p.executados) / p.chamados) / 10 : 0,
  }))
}

/** Totais gerais (todas as praças) — mesma regra do ticket/conversão. */
export function totalGeral(linhas: ResumoPraca[]) {
  const t = linhas.reduce(
    (a, l) => ({
      chamados: a.chamados + l.chamados, executados: a.executados + l.executados,
      agendados: a.agendados + l.agendados, cancelados: a.cancelados + l.cancelados,
      faturado: a.faturado + l.faturado, recebido: a.recebido + l.recebido, os_qtd: a.os_qtd + l.os_qtd,
      receita_terceirizado: a.receita_terceirizado + l.receita_terceirizado,
    }),
    { chamados: 0, executados: 0, agendados: 0, cancelados: 0, faturado: 0, recebido: 0, os_qtd: 0, receita_terceirizado: 0 },
  )
  return {
    ...t,
    a_receber: t.faturado - t.recebido,
    ticket_medio: t.os_qtd ? Math.round((t.faturado / t.os_qtd) * 100) / 100 : 0,
    taxa_conversao: t.chamados ? Math.round((1000 * t.executados) / t.chamados) / 10 : 0,
  }
}

export async function ranking(sb: SupabaseClient, dimensao: DimensaoRanking, f: FiltroPainel): Promise<LinhaRanking[]> {
  const { data, error } = await sb.rpc('ranking', {
    p_dimensao: dimensao, p_inicio: f.inicio, p_fim: f.fim, p_praca: f.praca_id ?? null, p_marca: f.marca_id ?? null,
  })
  if (error) throw new Error(error.message)
  return (data as LinhaRanking[]).map((r) => ({
    ...r,
    chamados: num(r.chamados), executados: num(r.executados), faturado: num(r.faturado),
    ticket_medio: num(r.ticket_medio), taxa_conversao: num(r.taxa_conversao),
  }))
}
