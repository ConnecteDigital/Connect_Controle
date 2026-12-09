import type { SupabaseClient } from '@supabase/supabase-js'
import type { Endereco } from '@/lib/types'
import { normalizaTelefone } from '@/lib/domain/telefone'
import { traduzErro } from './chamados'

/* =====================================================================
   Orçamentos (tabela da migration 0002). O banco numera (ORC-000001),
   calcula subtotal/total e carimba enviado_em/decidido_em; aprovar passa
   pela RPC aprovar_orcamento, que cria/vincula o chamado.
   ===================================================================== */

export type StatusOrcamento = 'aberto' | 'enviado' | 'aprovado' | 'recusado' | 'expirado'

export interface ItemOrcamento {
  servico_id: string | null
  descricao: string
  quantidade: number
  unidade: string
  valor_unitario: number
}

export interface Orcamento extends Endereco {
  id: string
  empresa_id: string
  numero: string
  praca_id: string
  marca_id: string
  chamado_id: string | null
  cliente_id: string | null
  nome_contato: string | null
  telefone: string | null
  problema: string | null
  itens: ItemOrcamento[]
  subtotal: number
  desconto: number
  total: number
  validade: string | null
  condicoes: string | null
  garantia: string | null
  observacoes: string | null
  status: StatusOrcamento
  motivo_recusa: string | null
  enviado_em: string | null
  decidido_em: string | null
  created_at: string
  updated_at: string
  /** nome de quem criou (profiles) */
  criador_nome: string | null
  /** número do chamado vinculado (CH-…) */
  chamado_numero: string | null
  /** técnico(s) que foram ao cliente e fizeram o orçamento */
  tecnico_id: string | null
  tecnico2_id: string | null
  /** "Carlos" ou "Carlos e Mayck" (sai no PDF) */
  tecnico_nome: string | null
}

export const STATUS_ORCAMENTO: { v: StatusOrcamento; l: string; cor: string }[] = [
  { v: 'aberto', l: 'Aberto', cor: 'var(--st-chamado)' },
  { v: 'enviado', l: 'Enviado', cor: 'var(--st-agendado)' },
  { v: 'aprovado', l: 'Aprovado', cor: 'var(--st-executado)' },
  { v: 'recusado', l: 'Recusado', cor: 'var(--st-cancelado)' },
  { v: 'expirado', l: 'Expirado', cor: 'var(--st-orcamento)' },
]
export const COR_ORCAMENTO = Object.fromEntries(STATUS_ORCAMENTO.map((s) => [s.v, s.cor])) as Record<StatusOrcamento, string>
export const ROTULO_ORCAMENTO = Object.fromEntries(STATUS_ORCAMENTO.map((s) => [s.v, s.l])) as Record<StatusOrcamento, string>

/** Aberto/enviado com validade vencida conta como expirado (sem precisar de job no banco). */
export function statusEfetivo(o: Pick<Orcamento, 'status' | 'validade'>, hoje: string): StatusOrcamento {
  if ((o.status === 'aberto' || o.status === 'enviado') && o.validade && o.validade < hoje) return 'expirado'
  return o.status
}

export interface FiltroOrcamentos {
  praca_id: string
  /** null = praça toda (todas as marcas) */
  marca_id: string | null
  /** yyyy-mm-dd (data de criação, fuso de São Paulo) */
  de?: string
  ate?: string
  limite?: number
}

type Linha = Omit<Orcamento, 'criador_nome' | 'chamado_numero' | 'tecnico_nome'> & {
  criador: { nome: string } | null
  chamado: { numero: string } | null
  tecnico: { nome: string } | null
  tecnico2: { nome: string } | null
}

function achata(r: Linha): Orcamento {
  const { criador, chamado, tecnico, tecnico2, ...o } = r
  return {
    ...o,
    itens: Array.isArray(o.itens) ? o.itens : [],
    subtotal: Number(o.subtotal),
    desconto: Number(o.desconto),
    total: Number(o.total),
    criador_nome: criador?.nome ?? null,
    chamado_numero: chamado?.numero ?? null,
    tecnico_id: o.tecnico_id ?? null,
    tecnico2_id: o.tecnico2_id ?? null,
    tecnico_nome: [tecnico?.nome, tecnico2?.nome].filter(Boolean).join(' e ') || null,
  }
}

const SELECT = '*, criador:profiles(nome), chamado:chamados(numero), tecnico:tecnicos!orcamentos_tecnico_id_fkey(nome), tecnico2:tecnicos!orcamentos_tecnico2_id_fkey(nome)'

export async function listarOrcamentos(sb: SupabaseClient, f: FiltroOrcamentos): Promise<Orcamento[]> {
  let q = sb.from('orcamentos').select(SELECT).eq('praca_id', f.praca_id)
    .order('created_at', { ascending: false }).limit(f.limite ?? 1000)
  if (f.marca_id) q = q.eq('marca_id', f.marca_id)
  if (f.de) q = q.gte('created_at', `${f.de}T00:00:00-03:00`)
  if (f.ate) q = q.lte('created_at', `${f.ate}T23:59:59.999-03:00`)
  const { data, error } = await q
  if (error) throw new Error(traduzErro(error.message))
  return (data as Linha[]).map(achata)
}

export async function obterOrcamento(sb: SupabaseClient, id: string): Promise<Orcamento | null> {
  const { data, error } = await sb.from('orcamentos').select(SELECT).eq('id', id).maybeSingle()
  if (error) throw new Error(traduzErro(error.message))
  return data ? achata(data as Linha) : null
}

export interface OrcamentoEntrada extends Partial<Endereco> {
  /** orçamento gerado a partir de um chamado */
  chamado_id?: string | null
  praca_id: string
  marca_id: string
  nome_contato: string
  telefone: string | null
  problema?: string | null
  itens: ItemOrcamento[]
  desconto: number
  validade: string | null
  condicoes?: string | null
  garantia?: string | null
  observacoes?: string | null
  tecnico_id?: string | null
  tecnico2_id?: string | null
}

export function validaOrcamento(e: OrcamentoEntrada): string | null {
  if (!e.nome_contato.trim()) return 'Informe o nome do cliente.'
  if (!e.itens.length) return 'Adicione pelo menos um item.'
  for (const i of e.itens) {
    if (!i.descricao.trim()) return 'Todo item precisa de descrição.'
    if (!(i.quantidade > 0)) return 'Quantidade precisa ser maior que zero.'
    if (!(i.valor_unitario >= 0)) return 'Valor não pode ser negativo.'
  }
  if (e.desconto < 0) return 'Desconto não pode ser negativo.'
  const subtotal = e.itens.reduce((s, i) => s + i.quantidade * i.valor_unitario, 0)
  if (e.desconto > subtotal) return 'Desconto maior que o valor dos itens.'
  return null
}

const vazio = (s: string | null | undefined) => (s?.trim() ? s.trim() : null)

/** Cria (id ausente) ou atualiza. Liga ao cliente existente pelo telefone, se houver. */
export async function salvarOrcamento(sb: SupabaseClient, empresaId: string, e: OrcamentoEntrada, id?: string): Promise<Orcamento> {
  const erro = validaOrcamento(e)
  if (erro) throw new Error(erro)

  let cliente_id: string | null = null
  const fone = normalizaTelefone(e.telefone)
  if (fone && fone.length >= 10) {
    const { data } = await sb.from('clientes').select('id').eq('telefone_norm', fone).limit(1).maybeSingle()
    cliente_id = (data as { id: string } | null)?.id ?? null
  }

  const linha = {
    praca_id: e.praca_id,
    marca_id: e.marca_id,
    cliente_id,
    nome_contato: e.nome_contato.trim(),
    telefone: vazio(e.telefone),
    cep: vazio(e.cep), logradouro: vazio(e.logradouro), numero_endereco: vazio(e.numero_endereco), complemento: vazio(e.complemento),
    bairro: vazio(e.bairro), cidade: vazio(e.cidade), uf: vazio(e.uf), referencia: vazio(e.referencia),
    problema: vazio(e.problema),
    ...(e.chamado_id ? { chamado_id: e.chamado_id } : {}),
    itens: e.itens.map((i) => ({
      servico_id: i.servico_id, descricao: i.descricao.trim(), quantidade: i.quantidade, unidade: i.unidade || 'UN', valor_unitario: i.valor_unitario,
    })),
    desconto: e.desconto,
    validade: e.validade,
    condicoes: vazio(e.condicoes),
    garantia: vazio(e.garantia),
    observacoes: vazio(e.observacoes),
    tecnico_id: e.tecnico_id || null,
    tecnico2_id: (e.tecnico_id && e.tecnico2_id !== e.tecnico_id && e.tecnico2_id) || null,
  }

  const q = id
    ? sb.from('orcamentos').update(linha).eq('id', id)
    : sb.from('orcamentos').insert({ ...linha, empresa_id: empresaId })
  const { data, error } = await q.select(SELECT).single()
  if (error) throw new Error(traduzErro(error.message))
  return achata(data as Linha)
}

async function mudar(sb: SupabaseClient, id: string, campos: Record<string, unknown>): Promise<void> {
  const { error } = await sb.from('orcamentos').update(campos).eq('id', id)
  if (error) throw new Error(traduzErro(error.message))
}

/** Saiu para o cliente (o banco carimba enviado_em na 1ª vez). */
export async function marcarEnviado(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('orcamentos').update({ status: 'enviado' }).eq('id', id).eq('status', 'aberto')
  if (error) throw new Error(traduzErro(error.message))
}

/** Aprova e devolve o id do chamado criado/vinculado. */
export async function aprovarOrcamento(sb: SupabaseClient, id: string): Promise<string> {
  const { data, error } = await sb.rpc('aprovar_orcamento', { p_id: id })
  if (error) throw new Error(traduzErro(error.message))
  return data as string
}

/**
 * Aprovou sem querer: volta para "aguardando resposta" (ou "aberto", se nunca
 * foi enviado). Só dá se o chamado ainda não tem OS. O chamado que só tinha
 * voltado para "chamado" por causa da aprovação volta para "orçamento".
 */
export async function desfazerAprovacao(sb: SupabaseClient, id: string): Promise<void> {
  const o = await obterOrcamento(sb, id)
  if (!o) throw new Error('Orçamento não encontrado.')
  if (o.status !== 'aprovado') throw new Error('Esse orçamento não está aprovado.')
  if (o.chamado_id) {
    const [{ data: ch }, { count }] = await Promise.all([
      sb.from('chamados').select('numero, status').eq('id', o.chamado_id).maybeSingle(),
      sb.from('ordens_servico').select('id', { count: 'exact', head: true }).eq('chamado_id', o.chamado_id),
    ])
    if (ch?.status === 'executado' || (count ?? 0) > 0) throw new Error(`O chamado ${ch?.numero ?? ''} já tem OS — para desfazer, exclua a OS primeiro.`)
    if (ch?.status === 'chamado') {
      const { error } = await sb.from('chamados').update({ status: 'orcamento' }).eq('id', o.chamado_id).eq('status', 'chamado')
      if (error) throw new Error(traduzErro(error.message))
    }
  }
  await mudar(sb, id, { status: o.enviado_em ? 'enviado' : 'aberto', decidido_em: null })
}

export async function recusarOrcamento(sb: SupabaseClient, id: string, motivo: string | null): Promise<void> {
  await mudar(sb, id, { status: 'recusado', motivo_recusa: vazio(motivo) })
}

/** Vencido: só estende a validade (mantém aberto/enviado). */
export async function renovarValidade(sb: SupabaseClient, id: string, validade: string): Promise<void> {
  await mudar(sb, id, { validade })
}

/** Recusado volta para aberto, opcionalmente com nova validade. */
export async function reabrirOrcamento(sb: SupabaseClient, id: string, validade: string | null): Promise<void> {
  await mudar(sb, id, { status: 'aberto', motivo_recusa: null, ...(validade ? { validade } : {}) })
}
