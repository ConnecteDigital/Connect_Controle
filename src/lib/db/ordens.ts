import type { SupabaseClient } from '@supabase/supabase-js'
import type { MetodoPagamento, OrdemServico, OsItem, PagamentoLinha, StatusPagamento } from '@/lib/types'
import { traduzErro } from './chamados'

/* =====================================================================
   Tela de Ordens de serviço: lista (com o chamado e o técnico) e registro
   de pagamento. A OS em si é criada/editada no chamado (salvarOs em os.ts);
   aqui só se acrescenta pagamento — o banco recalcula valor_pago e
   status_pagamento (trigger _os_before).
   ===================================================================== */

/** Linha de pagamento como guardada no jsonb (data é opcional nas antigas). */
export interface Pagamento extends PagamentoLinha {
  /** yyyy-mm-dd */
  data?: string
}

export interface OsLista extends Omit<OrdemServico, 'pagamentos'> {
  pagamentos: Pagamento[]
  itens: OsItem[]
  tecnico_nome: string | null
  /** serviço dividido com outro técnico */
  tecnico2_nome: string | null
  chamado: {
    id: string
    numero: string
    praca_id: string
    marca_id: string
    regiao_id?: string | null
    nome_contato: string | null
    telefone: string | null
    logradouro: string | null
    numero_endereco: string | null
    complemento: string | null
    bairro: string | null
    cidade: string | null
    problema: string | null
  }
}

export const METODOS: { v: MetodoPagamento; l: string }[] = [
  { v: 'pix', l: 'Pix' }, { v: 'dinheiro', l: 'Dinheiro' }, { v: 'cartao_credito', l: 'Cartão' },
  { v: 'cartao_debito', l: 'Débito' }, { v: 'boleto', l: 'Boleto' }, { v: 'link_pagamento', l: 'Link' },
]
export const ROTULO_METODO: Record<MetodoPagamento, string> = {
  pix: 'Pix', dinheiro: 'Dinheiro', cartao_credito: 'Cartão de crédito', cartao_debito: 'Cartão de débito', boleto: 'Boleto',
  link_pagamento: 'Link de pagamento',
}

export const STATUS_PAGAMENTO: { v: StatusPagamento; l: string; cor: string }[] = [
  { v: 'pendente', l: 'Pendente', cor: 'var(--st-orcamento)' },
  { v: 'parcial', l: 'Parcial', cor: 'var(--st-agendado)' },
  { v: 'pago', l: 'Pago', cor: 'var(--st-executado)' },
]
export const COR_PAGAMENTO = Object.fromEntries(STATUS_PAGAMENTO.map((s) => [s.v, s.cor])) as Record<StatusPagamento, string>
export const ROTULO_PAGAMENTO = Object.fromEntries(STATUS_PAGAMENTO.map((s) => [s.v, s.l])) as Record<StatusPagamento, string>

export interface FiltroOs {
  /** null = rede toda */
  praca_id: string | null
  /** null = todas as marcas */
  marca_id: string | null
  /** yyyy-mm-dd (data de execução) */
  de?: string
  ate?: string
  limite?: number
}

const SELECT = `*, itens:os_itens(*), tecnico:tecnicos!ordens_servico_tecnico_id_fkey(nome), tecnico2:tecnicos!ordens_servico_tecnico2_id_fkey(nome),
  chamado:chamados!inner(id, numero, praca_id, marca_id, regiao_id, nome_contato, telefone, logradouro, numero_endereco, complemento, bairro, cidade, problema, excluido_em)`

type Linha = Omit<OsLista, 'tecnico_nome' | 'tecnico2_nome'> & { tecnico: { nome: string } | null; tecnico2: { nome: string } | null; chamado: OsLista['chamado'] & { excluido_em?: string | null } }

function achata(r: Linha): OsLista {
  const { tecnico, tecnico2, chamado, ...o } = r
  const { excluido_em: _ignorado, ...ch } = chamado
  void _ignorado
  return {
    ...o,
    subtotal: Number(o.subtotal), desconto: Number(o.desconto), total: Number(o.total), valor_empresa: Number(o.valor_empresa ?? o.total), valor_pago: Number(o.valor_pago),
    terceiro_valor: o.terceiro_valor == null ? null : Number(o.terceiro_valor), aluguel_maquina: o.aluguel_maquina == null ? null : Number(o.aluguel_maquina),
    comissao_valor: Number(o.comissao_valor), comissao_percentual: o.comissao_percentual === null ? null : Number(o.comissao_percentual),
    comissao2_valor: Number(o.comissao2_valor ?? 0), comissao2_percentual: o.comissao2_percentual == null ? null : Number(o.comissao2_percentual),
    pagamentos: Array.isArray(o.pagamentos) ? o.pagamentos.map((p) => ({ ...p, valor: Number(p.valor) })) : [],
    itens: [...(o.itens ?? [])].sort((a, b) => a.ordem - b.ordem).map((i) => ({ ...i, quantidade: Number(i.quantidade), valor_unitario: Number(i.valor_unitario), total: Number(i.total) })),
    tecnico_nome: tecnico?.nome ?? null,
    tecnico2_nome: tecnico2?.nome ?? null,
    chamado: ch,
  }
}

/** OS do período (data de execução), mais recentes primeiro, com chamado e técnico. */
export async function listarOs(sb: SupabaseClient, f: FiltroOs): Promise<OsLista[]> {
  let q = sb.from('ordens_servico').select(SELECT).is('chamado.excluido_em', null)
    .order('data_execucao', { ascending: false }).order('created_at', { ascending: false }).limit(f.limite ?? 1000)
  if (f.praca_id) q = q.eq('chamado.praca_id', f.praca_id)
  if (f.marca_id) q = q.eq('chamado.marca_id', f.marca_id)
  if (f.de) q = q.gte('data_execucao', f.de)
  if (f.ate) q = q.lte('data_execucao', f.ate)
  const { data, error } = await q
  if (error) throw new Error(traduzErro(error.message))
  return (data as unknown as Linha[]).map(achata)
}

/** OS de outro mês com parcela paga no período, e quanto entrou nele. */
export interface OsRecebidaFora { os: OsLista; recebido: number }

/**
 * OS feitas fora do período (antes ou depois) que tiveram parte paga nele —
 * ex.: serviço de outubro com boleto pago em dezembro. Mesma regra do
 * Financeiro (public.recebimentos_os_por_os).
 */
export async function osRecebidasForaDoPeriodo(sb: SupabaseClient, f: { de: string; ate: string; praca_id: string | null; marca_id: string | null }): Promise<OsRecebidaFora[]> {
  const { data, error } = await sb.rpc('recebimentos_os_por_os', { p_inicio: f.de, p_fim: f.ate, p_praca: f.praca_id, p_marca: f.marca_id })
  if (error) throw new Error(traduzErro(error.message))
  const soma = new Map<string, number>()
  for (const r of (data ?? []) as { os_id: string; data_execucao: string; valor: unknown }[]) {
    const d = String(r.data_execucao).slice(0, 10)
    if (d >= f.de && d <= f.ate) continue
    soma.set(r.os_id, Math.round(((soma.get(r.os_id) ?? 0) + Number(r.valor)) * 100) / 100)
  }
  if (!soma.size) return []
  const ids = [...soma.keys()].slice(0, 300)
  const { data: os, error: e2 } = await sb.from('ordens_servico').select(SELECT).in('id', ids).is('chamado.excluido_em', null)
    .order('data_execucao', { ascending: false })
  if (e2) throw new Error(traduzErro(e2.message))
  return (os as unknown as Linha[]).map(achata).map((o) => ({ os: o, recebido: soma.get(o.id) ?? 0 }))
}

/** Uma OS (link direto ?id= fora do período/filtro). */
export async function obterOs(sb: SupabaseClient, id: string): Promise<OsLista | null> {
  const { data, error } = await sb.from('ordens_servico').select(SELECT).eq('id', id).maybeSingle()
  if (error) throw new Error(traduzErro(error.message))
  return data ? achata(data as unknown as Linha) : null
}

export interface NovoPagamento {
  metodo: MetodoPagamento
  valor: number
  data: string
}

/**
 * Acrescenta uma linha de pagamento à OS. O banco soma as linhas e define
 * pago/parcial/pendente. Devolve a OS atualizada (cabeçalho).
 */
export async function registrarPagamento(sb: SupabaseClient, osId: string, p: NovoPagamento): Promise<OrdemServico> {
  if (!(p.valor > 0)) throw new Error('Informe um valor maior que zero.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.data)) throw new Error('Data inválida.')
  const { data: atual, error: e1 } = await sb.from('ordens_servico').select('id, total, valor_empresa, valor_pago, pagamentos, updated_at').eq('id', osId).maybeSingle()
  if (e1) throw new Error(traduzErro(e1.message))
  if (!atual) throw new Error('OS não encontrada.')
  const linhas: Pagamento[] = Array.isArray(atual.pagamentos) ? atual.pagamentos : []
  // OS antiga marcada como paga sem linhas: o que já constava vira uma linha, para a soma não zerar
  if (!linhas.length && Number(atual.valor_pago) > 0) linhas.push({ metodo: 'dinheiro', valor: Number(atual.valor_pago) })
  // terceirizado: só a parte da empresa passa pelo caixa
  const falta = Math.round((Number(atual.valor_empresa ?? atual.total) - linhas.filter((l) => !l.pendente).reduce((s, l) => s + Number(l.valor), 0)) * 100) / 100
  if (p.valor > falta + 0.005) throw new Error(falta > 0 ? `O valor passa do que falta receber (${falta.toFixed(2).replace('.', ',')}).` : 'Essa OS já está paga.')

  // updated_at na condição: se alguém registrou outro pagamento no meio, não sobrescreve
  // o que foi recebido abate as partes "a receber" (pelo vencimento mais próximo)
  let sobra = p.valor
  const pendentes = linhas.filter((l) => l.pendente).sort((x, y) => (x.vencimento ?? '').localeCompare(y.vencimento ?? ''))
  for (const l of pendentes) {
    if (sobra <= 0.005) break
    const abate = Math.min(Number(l.valor), sobra)
    l.valor = Math.round((Number(l.valor) - abate) * 100) / 100
    sobra = Math.round((sobra - abate) * 100) / 100
  }
  const novas = [...linhas.filter((l) => !l.pendente || l.valor > 0.005), { metodo: p.metodo, valor: p.valor, data: p.data }]
  const { data, error } = await sb.from('ordens_servico')
    .update({ pagamentos: novas })
    .eq('id', osId).eq('updated_at', atual.updated_at)
    .select('*').maybeSingle()
  if (error) throw new Error(traduzErro(error.message))
  if (!data) throw new Error('A OS mudou enquanto você registrava. Confira e tente de novo.')
  return data as OrdemServico
}

/** Linha do relatório de OS (impressão do Painel): só o que sai na folha. */
export interface OsRelatorio {
  id: string
  numero: string
  data_execucao: string
  total: number
  valor_empresa: number
  valor_pago: number
  status_pagamento: StatusPagamento
  pagamentos: Pagamento[]
  tecnico_nome: string | null
  tecnico2_nome: string | null
  praca_id: string
  marca_id: string
  chamado_numero: string
  cliente: string | null
}

/**
 * Todas as OS do período (data de execução) para o relatório impresso —
 * mesma regra do Painel (chamado não excluído). Busca em páginas de 1000
 * (limite da API), em ordem de data.
 */
export async function osDoPeriodo(sb: SupabaseClient, f: {
  de: string | null; ate: string | null; praca_id: string | null; marca_id: string | null
  /** só as OS deste técnico (sozinho ou dividindo o serviço) */
  tecnico_id?: string | null
  status?: StatusPagamento | null
}): Promise<OsRelatorio[]> {
  const sel = `id, numero, data_execucao, total, valor_empresa, valor_pago, status_pagamento, pagamentos, created_at,
    tecnico:tecnicos!ordens_servico_tecnico_id_fkey(nome), tecnico2:tecnicos!ordens_servico_tecnico2_id_fkey(nome),
    chamado:chamados!inner(numero, praca_id, marca_id, nome_contato, excluido_em)`
  type R = {
    id: string; numero: string; data_execucao: string; total: unknown; valor_empresa: unknown; valor_pago: unknown
    status_pagamento: StatusPagamento; pagamentos: unknown
    tecnico: { nome: string } | null; tecnico2: { nome: string } | null
    chamado: { numero: string; praca_id: string; marca_id: string; nome_contato: string | null }
  }
  // um ou mais ids (o mesmo técnico cadastrado em mais de uma base), separados por vírgula
  const tecIds = f.tecnico_id ? f.tecnico_id.split(',') : []
  if (tecIds.some((x) => !/^[0-9a-f-]{36}$/i.test(x))) return []
  const out: OsRelatorio[] = []
  for (let de = 0; de < 20000; de += 1000) {
    let q = sb.from('ordens_servico').select(sel).is('chamado.excluido_em', null)
    if (f.de) q = q.gte('data_execucao', f.de)
    if (f.ate) q = q.lte('data_execucao', f.ate)
    if (tecIds.length) q = q.or(`tecnico_id.in.(${tecIds.join(',')}),tecnico2_id.in.(${tecIds.join(',')})`)
    if (f.status) q = q.eq('status_pagamento', f.status)
    q = q.order('data_execucao').order('created_at').order('id')
    if (f.praca_id) q = q.eq('chamado.praca_id', f.praca_id)
    if (f.marca_id) q = q.eq('chamado.marca_id', f.marca_id)
    const { data, error } = await q.range(de, de + 999)
    if (error) throw new Error(traduzErro(error.message))
    const linhas = (data ?? []) as unknown as R[]
    for (const r of linhas) {
      out.push({
        id: r.id, numero: r.numero, data_execucao: r.data_execucao.slice(0, 10),
        total: Number(r.total), valor_empresa: Number(r.valor_empresa ?? r.total), valor_pago: Number(r.valor_pago),
        status_pagamento: r.status_pagamento,
        pagamentos: Array.isArray(r.pagamentos) ? (r.pagamentos as Pagamento[]).map((p) => ({ ...p, valor: Number(p.valor) })) : [],
        tecnico_nome: r.tecnico?.nome ?? null, tecnico2_nome: r.tecnico2?.nome ?? null,
        praca_id: r.chamado.praca_id, marca_id: r.chamado.marca_id, chamado_numero: r.chamado.numero,
        cliente: r.chamado.nome_contato?.trim() || null,
      })
    }
    if (linhas.length < 1000) break
  }
  return out
}
