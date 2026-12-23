import type { SupabaseClient } from '@supabase/supabase-js'
import type { StatusPagamento, Tecnico } from '@/lib/types'
import { traduzErro } from './chamados'
import { cpfValido, mascaraCpf } from '@/lib/domain/multas'

/** Números do técnico no período (normalmente o mês corrente). */
export interface NumerosTecnico {
  /** chamados agendados para ele no período (qualquer status) */
  visitas: number
  /** OS executadas no período */
  executadas: number
  /** soma das OS no período */
  faturado: number
  /** comissão das OS do período */
  comissao: number
  /** comissão ainda não paga (todas as OS em aberto, não só do período) */
  comissao_a_pagar: number
}

export interface TecnicoLinha extends Tecnico {
  numeros: NumerosTecnico
}

export interface UltimaOs {
  id: string
  numero: string
  data_execucao: string
  total: number
  status_pagamento: StatusPagamento
  comissao_valor: number
  comissao_paga: boolean
  /** serviço dividido com outro técnico (total = metade dele) */
  dividido: boolean
  chamado_id: string
  cliente: string | null
  bairro: string | null
  problema: string | null
}

export type DadosTecnico = Pick<Tecnico, 'nome' | 'telefone' | 'praca_id' | 'grupo_whatsapp_url' | 'percentual_comissao' | 'ativo'> & Pick<Partial<Tecnico>, 'cpf' | 'cnh' | 'pracas_extra'>

const zero = (): NumerosTecnico => ({ visitas: 0, executadas: 0, faturado: 0, comissao: 0, comissao_a_pagar: 0 })

/** Todos os técnicos (ativos e inativos) com os números do período. */
export async function listarTecnicos(sb: SupabaseClient, de: string, ate: string): Promise<TecnicoLinha[]> {
  const [tec, os, visitas, abertas] = await Promise.all([
    sb.from('tecnicos').select('*').order('ativo', { ascending: false }).order('nome'),
    // os_tecnicos: uma linha por técnico por OS (serviço dividido conta metade pra cada)
    sb.from('os_tecnicos').select('tecnico_id,base,comissao_valor').gte('data_execucao', de).lte('data_execucao', ate).limit(5000),
    sb.from('chamados').select('tecnico_id').gte('agendado_data', de).lte('agendado_data', ate).not('tecnico_id', 'is', null).is('excluido_em', null).limit(5000),
    sb.from('os_tecnicos').select('tecnico_id,comissao_valor').eq('comissao_paga', false).gt('comissao_valor', 0).limit(5000),
  ])
  if (tec.error) throw new Error(traduzErro(tec.error.message))
  const num = new Map<string, NumerosTecnico>()
  const de_ = (id: string) => { let n = num.get(id); if (!n) { n = zero(); num.set(id, n) } return n }
  for (const o of (os.data ?? []) as { tecnico_id: string; base: number | string; comissao_valor: number | string }[]) {
    const n = de_(o.tecnico_id)
    n.executadas++
    n.faturado += Number(o.base ?? 0)
    n.comissao += Number(o.comissao_valor ?? 0)
  }
  for (const c of (visitas.data ?? []) as { tecnico_id: string }[]) de_(c.tecnico_id).visitas++
  for (const o of (abertas.data ?? []) as { tecnico_id: string; comissao_valor: number | string }[]) de_(o.tecnico_id).comissao_a_pagar += Number(o.comissao_valor ?? 0)
  return ((tec.data ?? []) as Tecnico[]).map((t) => ({ ...t, percentual_comissao: Number(t.percentual_comissao), numeros: num.get(t.id) ?? zero() }))
}

/** Últimas OS do técnico (para o painel). */
export async function ultimasOsDoTecnico(sb: SupabaseClient, tecnicoId: string, limite = 8): Promise<UltimaOs[]> {
  const { data, error } = await sb
    .from('os_tecnicos')
    .select('os_id,numero,data_execucao,base,status_pagamento,comissao_valor,comissao_paga,parceiro_id,chamado_id,cliente,bairro,problema')
    .eq('tecnico_id', tecnicoId)
    .order('data_execucao', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limite)
  if (error) throw new Error(traduzErro(error.message))
  type Linha = Omit<UltimaOs, 'id' | 'total' | 'dividido'> & { os_id: string; base: number | string; parceiro_id: string | null }
  return ((data ?? []) as unknown as Linha[]).map(({ os_id, base, parceiro_id, ...o }) => ({
    ...o,
    id: os_id,
    total: Number(base),
    dividido: !!parceiro_id,
    comissao_valor: Number(o.comissao_valor),
  }))
}

export function validaTecnico(d: Partial<DadosTecnico>): string | null {
  if (d.nome !== undefined && !d.nome.trim()) return 'Informe o nome do técnico.'
  if (d.percentual_comissao !== undefined) {
    const p = Number(d.percentual_comissao)
    if (!Number.isFinite(p) || p < 0 || p > 100) return 'A comissão precisa ficar entre 0% e 100%.'
  }
  if (d.grupo_whatsapp_url && !/^https?:\/\//i.test(d.grupo_whatsapp_url.trim())) return 'O link do grupo precisa começar com https://'
  if (d.cpf && d.cpf.trim() && !cpfValido(d.cpf)) return 'CPF inválido. Confira os números.'
  return null
}

function limpa(d: Partial<DadosTecnico>): Partial<DadosTecnico> {
  const r: Partial<DadosTecnico> = { ...d }
  if (r.nome !== undefined) r.nome = r.nome.trim()
  if (r.telefone !== undefined) r.telefone = r.telefone?.trim() || null
  if (r.grupo_whatsapp_url !== undefined) r.grupo_whatsapp_url = r.grupo_whatsapp_url?.trim() || null
  if (r.praca_id !== undefined) r.praca_id = r.praca_id || null
  if (r.percentual_comissao !== undefined) r.percentual_comissao = Number(r.percentual_comissao)
  if (r.cpf !== undefined) r.cpf = r.cpf?.trim() ? mascaraCpf(r.cpf) : null
  if (r.cnh !== undefined) r.cnh = r.cnh?.replace(/\D/g, '') || null
  // outras bases que ele também atende (sem repetir, sem a base principal)
  if (r.pracas_extra !== undefined) r.pracas_extra = [...new Set((r.pracas_extra ?? []).filter((x) => x && x !== r.praca_id))]
  return r
}

export async function criarTecnico(sb: SupabaseClient, empresaId: string, d: DadosTecnico): Promise<Tecnico> {
  const erro = validaTecnico(d)
  if (erro) throw new Error(erro)
  const { data, error } = await sb.from('tecnicos').insert({ ...limpa(d), empresa_id: empresaId }).select('*').single()
  if (error) throw new Error(traduzErro(error.message))
  return data as Tecnico
}

export async function atualizarTecnico(sb: SupabaseClient, id: string, campos: Partial<DadosTecnico>): Promise<Tecnico> {
  const erro = validaTecnico(campos)
  if (erro) throw new Error(erro)
  const { data, error } = await sb.from('tecnicos').update(limpa(campos)).eq('id', id).select('*').maybeSingle()
  if (error) throw new Error(traduzErro(error.message))
  if (!data) throw new Error('Você não tem permissão para isso.')
  return data as Tecnico
}
