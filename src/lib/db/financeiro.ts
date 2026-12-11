import type { SupabaseClient } from '@supabase/supabase-js'
import { traduzErro } from './chamados'

/* =====================================================================
   Financeiro, comissões e notas fiscais (migration 0002).
   Tudo pela RLS: só master/financeiro escrevem; o app só monta a tela.
   ===================================================================== */

export type TipoLancamento = 'entrada' | 'saida'
export type StatusLancamento = 'pendente' | 'pago' | 'cancelado'

export interface CategoriaFinanceira {
  id: string
  tipo: TipoLancamento
  nome: string
  cor: string | null
  ordem: number
  ativo: boolean
}

export interface Lancamento {
  id: string
  tipo: TipoLancamento
  categoria_id: string | null
  descricao: string
  valor: number
  data_competencia: string
  vencimento: string
  pago_em: string | null
  status: StatusLancamento
  forma_pagamento: string | null
  praca_id: string | null
  marca_id: string | null
  fornecedor: string | null
  tecnico_id: string | null
  os_id: string | null
  recorrente: boolean
  observacoes: string | null
  created_at: string
  updated_at: string
}

export interface ResumoFinanceiro {
  receita_os: number
  recebido_os: number
  a_receber_os: number
  entradas_avulsas: number
  saidas_pagas: number
  saidas_pendentes: number
  comissoes_a_pagar: number
  receita_terceirizado: number
  saldo: number
}

export interface FiltroFin {
  inicio: string
  fim: string
  /** null = rede toda */
  praca_id: string | null
}

const n = (v: unknown) => Number(v ?? 0)
const r2 = (v: number) => Math.round(v * 100) / 100

/* ------------------------------------------------------------ período */

export type AtalhoFin = 'mes' | 'mes_passado' | 'custom'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/

export function somaDias(d: string, dias: number): string {
  const [y, m, dd] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, dd + dias)).toISOString().slice(0, 10)
}

/** "em novembro", "em outubro de 2025", "de 01/09 a 30/11" (para frases). */
export function rotuloPeriodo(inicio: string, fim: string, hoje: string): string {
  const [y, m] = inicio.split('-').map(Number)
  const ultimo = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  if (inicio.endsWith('-01') && fim === ultimo) {
    return `em ${MESES[m - 1]}${String(y) !== hoje.slice(0, 4) ? ` de ${y}` : ''}`
  }
  const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
  return inicio === fim ? `em ${ddmm(inicio)}` : `de ${ddmm(inicio)} a ${ddmm(fim)}`
}

/** Valida datas vindas da URL (personalizado). Máximo de ~13 meses. */
export function periodoPersonalizado(de: string | undefined, ate: string | undefined): { inicio: string; fim: string } | null {
  if (!de || !ate || !DATA_RE.test(de) || !DATA_RE.test(ate)) return null
  const [a, b] = de <= ate ? [de, ate] : [ate, de]
  if (Number.isNaN(Date.parse(a)) || Number.isNaN(Date.parse(b))) return null
  if (somaDias(a, 400) < b) return null
  return { inicio: a, fim: b }
}

/* ------------------------------------------------------------ categorias e lançamentos */

/** Paleta sóbria para categorias sem cor cadastrada (pela ordem). */
const PALETA = ['#c2410c', '#2563eb', '#0e7490', '#7c3aed', '#15803d', '#b45309', '#be123c', '#4f46e5', '#0f766e', '#78716c']

export function corCategoria(c: Pick<CategoriaFinanceira, 'cor' | 'ordem' | 'nome'> | null | undefined): string {
  if (!c) return 'var(--foreground-faint)'
  if (c.cor) return c.cor
  if (c.nome === 'Outros') return '#78716c'
  return PALETA[Math.abs(c.ordem - 1) % PALETA.length]
}

export async function listarCategorias(sb: SupabaseClient): Promise<CategoriaFinanceira[]> {
  const { data, error } = await sb.from('categorias_financeiras').select('*').eq('ativo', true).order('tipo').order('ordem').order('nome')
  if (error) throw new Error(error.message)
  return data as CategoriaFinanceira[]
}

/**
 * Lançamentos com vencimento no período + pendentes que já venceram antes
 * (para não sumirem da tela quando o mês vira). Mais recentes primeiro.
 */
export async function listarLancamentos(sb: SupabaseClient, f: FiltroFin, limite = 2000): Promise<Lancamento[]> {
  let q = sb
    .from('lancamentos')
    .select('*')
    .or(`and(vencimento.gte.${f.inicio},vencimento.lte.${f.fim}),and(status.eq.pendente,vencimento.lt.${f.inicio})`)
    .order('vencimento', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limite)
  if (f.praca_id) q = q.eq('praca_id', f.praca_id)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return (data as Lancamento[]).map((l) => ({ ...l, valor: n(l.valor) }))
}

export async function resumoFinanceiro(sb: SupabaseClient, f: FiltroFin): Promise<ResumoFinanceiro> {
  const { data, error } = await sb.rpc('resumo_financeiro', { p_inicio: f.inicio, p_fim: f.fim, p_praca: f.praca_id })
  if (error) throw new Error(error.message)
  const r = ((data as ResumoFinanceiro[] | null) ?? [])[0]
  return {
    receita_os: n(r?.receita_os), recebido_os: n(r?.recebido_os), a_receber_os: n(r?.a_receber_os),
    entradas_avulsas: n(r?.entradas_avulsas), saidas_pagas: n(r?.saidas_pagas), saidas_pendentes: n(r?.saidas_pendentes),
    comissoes_a_pagar: n(r?.comissoes_a_pagar), receita_terceirizado: n(r?.receita_terceirizado), saldo: n(r?.saldo),
  }
}

export interface EntradaLancamento {
  tipo: TipoLancamento
  valor: number
  descricao: string
  categoria_id: string | null
  praca_id: string | null
  marca_id: string | null
  fornecedor: string | null
  vencimento: string
  /** preenchido = já pago */
  pago_em: string | null
  recorrente: boolean
  observacoes: string | null
}

export function validaLancamento(e: EntradaLancamento): string | null {
  if (e.tipo !== 'entrada' && e.tipo !== 'saida') return 'Escolha entrada ou saída.'
  if (!(e.valor > 0)) return 'Informe um valor maior que zero.'
  if (e.valor > 10_000_000) return 'Valor alto demais, confira.'
  if (!e.descricao.trim()) return 'Descreva o lançamento.'
  if (!DATA_RE.test(e.vencimento)) return 'Informe o vencimento.'
  if (e.pago_em && !DATA_RE.test(e.pago_em)) return 'Data de pagamento inválida.'
  return null
}

function linhaLancamento(e: EntradaLancamento) {
  return {
    tipo: e.tipo,
    valor: r2(e.valor),
    descricao: e.descricao.trim(),
    categoria_id: e.categoria_id || null,
    praca_id: e.praca_id || null,
    marca_id: e.marca_id || null,
    fornecedor: e.fornecedor?.trim() || null,
    vencimento: e.vencimento,
    data_competencia: e.vencimento,
    pago_em: e.pago_em || null,
    status: e.pago_em ? 'pago' : 'pendente',
    recorrente: e.recorrente,
    observacoes: e.observacoes?.trim() || null,
  }
}

export async function criarLancamento(sb: SupabaseClient, empresaId: string, e: EntradaLancamento): Promise<Lancamento> {
  const erro = validaLancamento(e)
  if (erro) throw new Error(erro)
  const { data, error } = await sb.from('lancamentos').insert({ empresa_id: empresaId, ...linhaLancamento(e) }).select('*').single()
  if (error) throw new Error(traduzErro(error.message))
  return data as Lancamento
}

export async function editarLancamento(sb: SupabaseClient, id: string, e: EntradaLancamento): Promise<Lancamento> {
  const erro = validaLancamento(e)
  if (erro) throw new Error(erro)
  const { data, error } = await sb.from('lancamentos').update(linhaLancamento(e)).eq('id', id).select('*').single()
  if (error) throw new Error(traduzErro(error.message))
  return data as Lancamento
}

/** pago (com data), pendente (desfaz pagamento) ou cancelado. */
export async function mudarStatusLancamento(sb: SupabaseClient, id: string, status: StatusLancamento, pagoEm?: string | null): Promise<void> {
  if (status === 'pago' && pagoEm && !DATA_RE.test(pagoEm)) throw new Error('Data de pagamento inválida.')
  const { error } = await sb.from('lancamentos')
    .update({ status, pago_em: status === 'pago' ? pagoEm ?? null : null })
    .eq('id', id)
  if (error) throw new Error(traduzErro(error.message))
}

/* ------------------------------------------------------------ fluxo por semana */

export interface SemanaFluxo {
  /** yyyy-mm-dd (primeiro dia da semana dentro do período) */
  inicio: string
  fim: string
  entradas: number
  saidas: number
}

const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1

/**
 * Semanas segunda→domingo cortadas no período. Pontas com menos de 3 dias
 * juntam com a semana vizinha (evita barra de 1 dia no começo/fim do mês).
 */
export function semanasDoPeriodo(inicio: string, fim: string): SemanaFluxo[] {
  const out: SemanaFluxo[] = []
  let d = inicio
  while (d <= fim && out.length < 60) {
    const [y, m, dd] = d.split('-').map(Number)
    const dow = new Date(Date.UTC(y, m - 1, dd)).getUTCDay() || 7
    const fimSemana = somaDias(d, 7 - dow)
    const f = fimSemana < fim ? fimSemana : fim
    out.push({ inicio: d, fim: f, entradas: 0, saidas: 0 })
    d = somaDias(f, 1)
  }
  if (out.length > 2 && dias(out[0].inicio, out[0].fim) < 3) out.splice(0, 2, { ...out[1], inicio: out[0].inicio })
  const u = out.length - 1
  if (out.length > 2 && dias(out[u].inicio, out[u].fim) < 3) out.splice(u - 1, 2, { ...out[u - 1], fim: out[u].fim })
  return out
}

export interface RecebimentoOs {
  data_execucao: string
  recebido: number
}

/**
 * Entradas = OS recebidas (pela execução) + lançamentos de entrada pagos;
 * saídas = lançamentos de saída pagos. Mesma base do resumo (vencimento).
 */
export function montarFluxo(inicio: string, fim: string, os: RecebimentoOs[], lancs: Lancamento[]): SemanaFluxo[] {
  const semanas = semanasDoPeriodo(inicio, fim)
  const achar = (d: string) => semanas.find((s) => d >= s.inicio && d <= s.fim)
  for (const o of os) {
    const s = achar(o.data_execucao)
    if (s) s.entradas += o.recebido
  }
  for (const l of lancs) {
    if (l.status !== 'pago') continue
    const s = achar(l.vencimento)
    if (!s) continue
    if (l.tipo === 'entrada') s.entradas += l.valor
    else s.saidas += l.valor
  }
  return semanas.map((s) => ({ ...s, entradas: r2(s.entradas), saidas: r2(s.saidas) }))
}

/** Recebido das OS no período (por data de execução), para o gráfico. */
export async function recebimentosOs(sb: SupabaseClient, f: FiltroFin): Promise<RecebimentoOs[]> {
  const out: RecebimentoOs[] = []
  const PAGINA = 1000
  for (let pagina = 0; pagina < 20; pagina++) {
    let q = sb
      .from('ordens_servico')
      .select('data_execucao,valor_empresa,valor_pago, chamado:chamados!inner(praca_id,excluido_em)')
      .gte('data_execucao', f.inicio)
      .lte('data_execucao', f.fim)
      .is('chamado.excluido_em', null)
    if (f.praca_id) q = q.eq('chamado.praca_id', f.praca_id)
    const { data, error } = await q.order('data_execucao').range(pagina * PAGINA, pagina * PAGINA + PAGINA - 1)
    if (error) throw new Error(error.message)
    for (const r of (data ?? []) as { data_execucao: string; valor_empresa: unknown; valor_pago: unknown }[]) {
      out.push({ data_execucao: r.data_execucao.slice(0, 10), recebido: Math.min(n(r.valor_pago), n(r.valor_empresa)) })
    }
    if (!data || data.length < PAGINA) break
  }
  return out
}

/* ------------------------------------------------------------ comissões */

export interface ComissaoTecnico {
  tecnico_id: string
  tecnico: string
  praca: string | null
  percentual: number
  os_qtd: number
  faturado: number
  comissao: number
  paga: number
  a_pagar: number
}

export interface OsComissao {
  id: string
  numero: string | null
  data_execucao: string
  tecnico_id: string
  /** base da comissão: o total, ou metade no serviço dividido */
  total: number
  /** serviço dividido com outro técnico */
  dividido: boolean
  comissao_percentual: number
  comissao_valor: number
  cliente: string | null
  problema: string | null
  bairro: string | null
}

export interface PagamentoComissao {
  id: string
  tecnico_id: string
  praca_id: string | null
  descricao: string
  valor: number
  pago_em: string
}

export async function comissoesPorTecnico(sb: SupabaseClient, f: FiltroFin): Promise<ComissaoTecnico[]> {
  const { data, error } = await sb.rpc('comissoes', { p_inicio: f.inicio, p_fim: f.fim, p_praca: f.praca_id })
  if (error) throw new Error(error.message)
  return ((data ?? []) as ComissaoTecnico[]).map((c) => ({
    ...c, percentual: n(c.percentual), os_qtd: n(c.os_qtd), faturado: n(c.faturado), comissao: n(c.comissao), paga: n(c.paga), a_pagar: n(c.a_pagar),
  }))
}

/** OS do período com comissão ainda não paga (mesma base do RPC comissoes). */
export async function osComissaoPendente(sb: SupabaseClient, f: FiltroFin): Promise<OsComissao[]> {
  // os_tecnicos: uma linha por técnico por OS (serviço dividido: base = metade)
  let q = sb
    .from('os_tecnicos')
    .select('os_id,numero,data_execucao,tecnico_id,parceiro_id,base,comissao_percentual,comissao_valor,cliente,problema,bairro')
    .eq('comissao_paga', false)
    .gt('comissao_valor', 0)
    .gte('data_execucao', f.inicio)
    .lte('data_execucao', f.fim)
    .order('data_execucao', { ascending: false })
    .limit(3000)
  if (f.praca_id) q = q.eq('praca_id', f.praca_id)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  type Linha = Omit<OsComissao, 'id' | 'total' | 'dividido'> & { os_id: string; base: unknown; parceiro_id: string | null }
  return ((data ?? []) as unknown as Linha[]).map(({ os_id, base, parceiro_id, ...o }) => ({
    ...o, id: os_id, total: n(base), dividido: !!parceiro_id, comissao_percentual: n(o.comissao_percentual), comissao_valor: n(o.comissao_valor),
  }))
}

/** Pagamentos de comissão (lançamentos de saída ligados a técnico), mais recentes primeiro. */
export async function pagamentosComissao(sb: SupabaseClient, desde: string, praca_id: string | null, limite = 300): Promise<PagamentoComissao[]> {
  let q = sb
    .from('lancamentos')
    .select('id,tecnico_id,praca_id,descricao,valor,pago_em,vencimento')
    .not('tecnico_id', 'is', null)
    .eq('tipo', 'saida')
    .eq('status', 'pago')
    .gte('vencimento', desde)
    .order('vencimento', { ascending: false })
    .limit(limite)
  if (praca_id) q = q.eq('praca_id', praca_id)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return ((data ?? []) as (PagamentoComissao & { vencimento: string })[]).map((p) => ({
    id: p.id, tecnico_id: p.tecnico_id, praca_id: p.praca_id, descricao: p.descricao, valor: n(p.valor), pago_em: p.pago_em ?? p.vencimento,
  }))
}

export async function pagarComissoes(sb: SupabaseClient, tecnicoId: string, osIds: string[], data: string, termosMulta: string[] = []): Promise<string> {
  if (!osIds.length) throw new Error('Selecione pelo menos uma OS.')
  if (!DATA_RE.test(data)) throw new Error('Informe a data do pagamento.')
  const { data: id, error } = await sb.rpc('pagar_comissoes', {
    p_tecnico: tecnicoId, p_os: osIds, p_data: data, ...(termosMulta.length ? { p_termos: termosMulta } : {}),
  })
  if (error) throw new Error(traduzErro(error.message))
  return id as string
}

/* ------------------------------------------------------------ notas fiscais */

export type StatusNota = 'rascunho' | 'processando' | 'emitida' | 'erro' | 'cancelada'
export type AbaNota = 'sem' | 'emitidas' | 'erro'

export interface OsNota {
  os_id: string
  numero: string | null
  data_execucao: string
  total: number
  status_pagamento: 'pago' | 'parcial' | 'pendente'
  cliente: string | null
  bairro: string | null
  cidade: string | null
  problema: string | null
  praca_id: string
  marca_id: string
  nota: { id: string; status: StatusNota; numero: string | null; emitida_em: string | null; mensagem: string | null } | null
}

/** Em qual aba a OS aparece (cancelada/rascunho = ainda sem nota). */
export function abaDaNota(o: Pick<OsNota, 'nota'>): AbaNota {
  const s = o.nota?.status
  if (s === 'emitida' || s === 'processando') return 'emitidas'
  if (s === 'erro') return 'erro'
  return 'sem'
}

/** OS executadas no período com a nota (se houver). */
export async function listarOsNotas(sb: SupabaseClient, f: FiltroFin, ambiente?: 'homologacao' | 'producao'): Promise<OsNota[]> {
  let q = sb
    .from('ordens_servico')
    .select('id,numero,data_execucao,total,status_pagamento, chamado:chamados!inner(nome_contato,bairro,cidade,problema,praca_id,marca_id,excluido_em), notas:notas_fiscais(id,status,numero,emitida_em,mensagem,created_at,ambiente)')
    .gte('data_execucao', f.inicio)
    .lte('data_execucao', f.fim)
    .is('chamado.excluido_em', null)
    .order('data_execucao', { ascending: false })
    .limit(3000)
  if (f.praca_id) q = q.eq('chamado.praca_id', f.praca_id)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  type NotaLinha = NonNullable<OsNota['nota']> & { created_at: string; ambiente: string }
  type Linha = {
    id: string; numero: string | null; data_execucao: string; total: unknown; status_pagamento: OsNota['status_pagamento']
    chamado: { nome_contato: string | null; bairro: string | null; cidade: string | null; problema: string | null; praca_id: string; marca_id: string } | null
    notas: NotaLinha[] | null
  }
  return ((data ?? []) as unknown as Linha[]).map((o) => {
    // a nota que vale: a não cancelada; senão a mais recente
    // só as notas do ambiente em uso (as de teste não contam na produção)
    const notas = [...(o.notas ?? [])].filter((x) => !ambiente || x.ambiente === ambiente).sort((a, b) => b.created_at.localeCompare(a.created_at))
    const nota = notas.find((x) => x.status !== 'cancelada') ?? notas[0] ?? null
    return {
      os_id: o.id, numero: o.numero, data_execucao: o.data_execucao, total: n(o.total), status_pagamento: o.status_pagamento,
      cliente: o.chamado?.nome_contato ?? null, bairro: o.chamado?.bairro ?? null, cidade: o.chamado?.cidade ?? null,
      problema: o.chamado?.problema ?? null, praca_id: o.chamado?.praca_id ?? '', marca_id: o.chamado?.marca_id ?? '',
      nota: nota ? { id: nota.id, status: nota.status, numero: nota.numero, emitida_em: nota.emitida_em, mensagem: nota.mensagem } : null,
    }
  })
}
