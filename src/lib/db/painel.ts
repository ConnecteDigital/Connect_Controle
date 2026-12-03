import type { SupabaseClient } from '@supabase/supabase-js'
import type { ChavePeriodo } from '@/lib/domain/periodo'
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
    faturado_anteriores: num(r.faturado_anteriores), os_anteriores: num(r.os_anteriores),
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
      'cancelados', 'receita_terceirizado', 'faturado', 'recebido', 'a_receber', 'os_qtd', 'faturado_anteriores', 'os_anteriores'] as const) {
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
      faturado_anteriores: a.faturado_anteriores + (l.faturado_anteriores ?? 0), os_anteriores: a.os_anteriores + (l.os_anteriores ?? 0),
      receita_terceirizado: a.receita_terceirizado + l.receita_terceirizado,
    }),
    { chamados: 0, executados: 0, agendados: 0, cancelados: 0, faturado: 0, recebido: 0, os_qtd: 0, receita_terceirizado: 0, faturado_anteriores: 0, os_anteriores: 0 },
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

/* ---------------------------------------------------------------- série diária */

export interface PontoFaturado {
  /** yyyy-mm-dd */
  dia: string
  total: number
}

export function somaDias(d: string, n: number): string {
  const [y, m, dd] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10)
}

/**
 * Faturado por dia de execução (mesma base do resumo: OS de chamado não excluído).
 * Devolve todos os dias do intervalo (zero onde não teve OS). Falhou → null.
 */
export async function faturadoPorDia(sb: SupabaseClient, f: FiltroPainel): Promise<PontoFaturado[] | null> {
  const porDia = new Map<string, number>()
  const PAGINA = 1000
  for (let pagina = 0; pagina < 30; pagina++) {
    let q = sb
      .from('ordens_servico')
      .select('data_execucao,total, chamado:chamados!inner(praca_id,marca_id,excluido_em)')
      .gte('data_execucao', f.inicio)
      .lte('data_execucao', f.fim)
      .is('chamado.excluido_em', null)
    if (f.praca_id) q = q.eq('chamado.praca_id', f.praca_id)
    if (f.marca_id) q = q.eq('chamado.marca_id', f.marca_id)
    const { data, error } = await q.order('data_execucao').range(pagina * PAGINA, pagina * PAGINA + PAGINA - 1)
    if (error) return null
    for (const r of (data ?? []) as { data_execucao: string; total: number | string | null }[]) {
      const dia = r.data_execucao.slice(0, 10)
      porDia.set(dia, (porDia.get(dia) ?? 0) + Number(r.total ?? 0))
    }
    if (!data || data.length < PAGINA) break
  }
  const dias: PontoFaturado[] = []
  for (let d = f.inicio; d <= f.fim; d = somaDias(d, 1)) dias.push({ dia: d, total: Math.round((porDia.get(d) ?? 0) * 100) / 100 })
  return dias
}

/* ---------------------------------------------------------------- comparação */

export type AtalhoPainel = 'hoje' | 'ontem' | 'semana' | 'mes' | 'mes_passado'

/**
 * Período anterior "justo" para comparar, sem contar dias que ainda não
 * aconteceram: dia → mesmo dia da semana passada; semana → semana passada até
 * o mesmo dia; mês → mês passado até o mesmo dia; mês passado → o anterior.
 */
export function periodoComparacao(atalho: AtalhoPainel | ChavePeriodo, inicio: string, fim: string, hoje: string): { inicio: string; fim: string; label: string } {
  const ate = fim > hoje ? hoje : fim
  if (atalho === 'ano' || atalho === 'ano_passado') {
    // ano anterior, até o mesmo dia
    const menosUmAno = (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4, 10) === '-02-29' ? '-02-28' : d.slice(4, 10)}`
    return { inicio: menosUmAno(inicio), fim: menosUmAno(ate), label: atalho === 'ano' ? 'vs. ano passado' : 'vs. ano anterior' }
  }
  if (atalho === 'custom' || atalho === 'tudo') {
    // o mesmo tanto de dias logo antes
    const dias = Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${inicio}T12:00:00Z`)) / 86400000)
    const fimAnt = somaDias(inicio, -1)
    return { inicio: somaDias(fimAnt, -dias), fim: fimAnt, label: 'vs. período anterior' }
  }
  if (atalho === 'hoje' || atalho === 'ontem') {
    const d = somaDias(inicio, -7)
    const dow = new Date(`${d}T12:00:00Z`).getUTCDay()
    const sem = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'][dow]
    return { inicio: d, fim: d, label: `vs. ${sem} passad${dow === 0 || dow === 6 ? 'o' : 'a'}` }
  }
  if (atalho === 'semana') return { inicio: somaDias(inicio, -7), fim: somaDias(ate, -7), label: 'vs. sem. passada' }
  const [y, m] = inicio.split('-').map(Number)
  const py = m === 1 ? y - 1 : y
  const pm = m === 1 ? 12 : m - 1
  const ultimo = new Date(Date.UTC(py, pm, 0)).getUTCDate()
  const ini = `${py}-${String(pm).padStart(2, '0')}-01`
  const dia = Math.min(Number(ate.slice(8, 10)), ultimo)
  return { inicio: ini, fim: `${ini.slice(0, 8)}${String(dia).padStart(2, '0')}`, label: atalho === 'mes' ? 'vs. mês passado' : 'vs. mês anterior' }
}
