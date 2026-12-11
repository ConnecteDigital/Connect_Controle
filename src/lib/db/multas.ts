import type { SupabaseClient } from '@supabase/supabase-js'
import { semFuncao } from './config'
import { traduzErro } from './chamados'
import { cpfValido, normalizaPlaca, placaValida, statusTermo, type StatusTermo } from '@/lib/domain/multas'
export * from '@/lib/domain/multas'

/* =====================================================================
   Multas da frota (migration 0047). Só a multa em que o técnico NÃO se
   indicou como condutor: a locadora cobra a multa + a multa por não
   indicação e o técnico reembolsa à vista, descontado das comissões.
   O termo (recibo + autorização de desconto) vai por link para ele
   assinar com o dedo — /assinar/multa/<token>.
   ===================================================================== */

export interface Viatura {
  id: string
  placa: string
  modelo: string | null
  praca_id: string | null
  /** motorista de costume (só sugestão: o carro troca quando vai pra manutenção) */
  tecnico_id: string | null
  ativo: boolean
  observacoes: string | null
}

export interface Multa {
  id: string
  praca_id: string | null
  viatura_id: string | null
  placa: string
  tecnico_id: string
  tecnico: string
  /** yyyy-mm-dd */
  data_infracao: string
  /** HH:MM */
  hora_infracao: string | null
  local: string | null
  infracao: string
  auto_infracao: string | null
  valor_multa: number
  valor_nao_indicacao: number
  outras_taxas: number
  valor_total: number
  observacoes: string | null
  termo_id: string | null
  created_at: string
}

export interface EventoTermo {
  evento: 'criado' | 'enviado' | 'aberto' | 'assinado' | 'descontado' | 'cancelado'
  quando: string
  autor: string | null
  ip: string | null
  dispositivo: string | null
  detalhe?: string | null
}

export interface TermoMulta {
  id: string
  numero: number
  token: string
  tecnico_id: string
  tecnico: string
  tecnico_telefone: string | null
  praca_id: string | null
  total: number
  created_at: string
  assinado_em: string | null
  assinado_nome: string | null
  descontado_em: string | null
  cancelado_em: string | null
  motivo_cancelamento: string | null
  documento_hash: string | null
  status: StatusTermo
  eventos: EventoTermo[]
}

export const n = (v: unknown) => Number(v ?? 0) || 0


/* ------------------------------------------------------------------ leitura */

export async function listarViaturas(sb: SupabaseClient): Promise<Viatura[]> {
  const { data, error } = await sb.from('viaturas').select('id,placa,modelo,praca_id,tecnico_id,ativo,observacoes').order('ativo', { ascending: false }).order('placa')
  if (error) {
    if (/viaturas/.test(error.message) && /does not exist|schema cache/.test(error.message)) return []
    throw new Error(traduzErro(error.message))
  }
  return (data ?? []) as Viatura[]
}

export async function listarMultas(sb: SupabaseClient): Promise<Multa[]> {
  const { data, error } = await sb
    .from('multas')
    .select('id,praca_id,viatura_id,placa,tecnico_id,data_infracao,hora_infracao,local,infracao,auto_infracao,valor_multa,valor_nao_indicacao,outras_taxas,valor_total,observacoes,termo_id,created_at,tecnico:tecnicos(nome)')
    .order('data_infracao', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(2000)
  if (error) {
    if (/multas/.test(error.message) && /does not exist|schema cache/.test(error.message)) return []
    throw new Error(traduzErro(error.message))
  }
  type Linha = Omit<Multa, 'tecnico'> & { tecnico: { nome: string } | null }
  return ((data ?? []) as unknown as Linha[]).map((m) => ({
    ...m,
    tecnico: m.tecnico?.nome ?? 'Técnico',
    hora_infracao: m.hora_infracao ? m.hora_infracao.slice(0, 5) : null,
    valor_multa: n(m.valor_multa), valor_nao_indicacao: n(m.valor_nao_indicacao), outras_taxas: n(m.outras_taxas), valor_total: n(m.valor_total),
  }))
}

const SELECT_TERMO = 'id,numero,token_publico,tecnico_id,tecnico_nome,praca_id,total,created_at,assinado_em,assinado_nome,descontado_em,cancelado_em,motivo_cancelamento,documento_hash,tecnico:tecnicos(telefone),eventos:termo_multa_eventos(evento,quando,autor,ip,user_agent,detalhe)'

type LinhaTermo = {
  id: string; numero: number; token_publico: string; tecnico_id: string; tecnico_nome: string; praca_id: string | null; total: unknown
  created_at: string; assinado_em: string | null; assinado_nome: string | null; descontado_em: string | null; cancelado_em: string | null
  motivo_cancelamento: string | null; documento_hash: string | null; tecnico: { telefone: string | null } | null
  eventos: { evento: EventoTermo['evento']; quando: string; autor: string | null; ip: string | null; user_agent: string | null; detalhe: string | null }[] | null
}

function achataTermo(t: LinhaTermo): TermoMulta {
  return {
    id: t.id, numero: t.numero, token: t.token_publico, tecnico_id: t.tecnico_id, tecnico: t.tecnico_nome,
    tecnico_telefone: t.tecnico?.telefone ?? null, praca_id: t.praca_id, total: n(t.total), created_at: t.created_at,
    assinado_em: t.assinado_em, assinado_nome: t.assinado_nome, descontado_em: t.descontado_em, cancelado_em: t.cancelado_em,
    motivo_cancelamento: t.motivo_cancelamento, documento_hash: t.documento_hash, status: statusTermo(t),
    eventos: (t.eventos ?? [])
      .map((e) => ({ evento: e.evento, quando: e.quando, autor: e.autor, ip: e.ip, dispositivo: e.user_agent, detalhe: e.detalhe }))
      .sort((a, b) => a.quando.localeCompare(b.quando)),
  }
}

export async function listarTermos(sb: SupabaseClient): Promise<TermoMulta[]> {
  const { data, error } = await sb.from('termos_multa').select(SELECT_TERMO).order('created_at', { ascending: false }).limit(1000)
  if (error) {
    if (/termos_multa/.test(error.message) && /does not exist|schema cache/.test(error.message)) return []
    throw new Error(traduzErro(error.message))
  }
  return ((data ?? []) as unknown as LinhaTermo[]).map(achataTermo)
}

/** Termos assinados e ainda não descontados (para a tela de comissões). */
export async function termosADescontar(sb: SupabaseClient): Promise<TermoMulta[]> {
  const { data, error } = await sb
    .from('termos_multa')
    .select(SELECT_TERMO)
    .not('assinado_em', 'is', null)
    .is('descontado_em', null)
    .is('cancelado_em', null)
    .order('assinado_em')
  if (error) {
    // sem a 0047 (ou sem permissão de ver multas): comissões segue sem desconto
    if (/termos_multa|permission/.test(error.message)) return []
    throw new Error(traduzErro(error.message))
  }
  return ((data ?? []) as unknown as LinhaTermo[]).map(achataTermo)
}

/* ------------------------------------------------------------------ escrita */

export interface MultaEntrada {
  praca_id: string | null
  viatura_id: string | null
  placa: string
  tecnico_id: string
  data_infracao: string
  hora_infracao: string | null
  local: string | null
  infracao: string
  auto_infracao: string | null
  valor_multa: number
  valor_nao_indicacao: number
  outras_taxas: number
  observacoes: string | null
}

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/

export function validaMulta(m: MultaEntrada, hoje: string): string | null {
  if (!placaValida(m.placa)) return 'Informe a placa do carro (ex.: ABC-1D23).'
  if (!m.tecnico_id) return 'Escolha o técnico que estava com o carro.'
  if (!DATA_RE.test(m.data_infracao)) return 'Informe a data da infração.'
  if (m.data_infracao > hoje) return 'A data da infração não pode ser no futuro.'
  if (m.hora_infracao && !/^\d{2}:\d{2}$/.test(m.hora_infracao)) return 'Hora inválida.'
  if (!m.infracao.trim()) return 'Descreva a infração (ex.: avançar o sinal vermelho).'
  if (!(m.valor_multa > 0)) return 'Informe o valor da multa.'
  if (m.valor_nao_indicacao < 0 || m.outras_taxas < 0) return 'Os valores não podem ser negativos.'
  if (m.valor_multa + m.valor_nao_indicacao + m.outras_taxas > 50000) return 'Valor alto demais. Confira.'
  return null
}

function limpaMulta(m: MultaEntrada) {
  const t = (s: string | null) => s?.trim() || null
  return {
    praca_id: m.praca_id || null, viatura_id: m.viatura_id || null, placa: normalizaPlaca(m.placa), tecnico_id: m.tecnico_id,
    data_infracao: m.data_infracao, hora_infracao: m.hora_infracao || null, local: t(m.local), infracao: m.infracao.trim(),
    auto_infracao: t(m.auto_infracao), valor_multa: m.valor_multa, valor_nao_indicacao: m.valor_nao_indicacao,
    outras_taxas: m.outras_taxas, observacoes: t(m.observacoes),
  }
}

export async function salvarMulta(sb: SupabaseClient, empresaId: string, id: string | null, m: MultaEntrada, hoje: string, autor: string): Promise<string> {
  const erro = validaMulta(m, hoje)
  if (erro) throw new Error(erro)
  const dados = limpaMulta(m)
  if (id) {
    const { data, error } = await sb.from('multas').update(dados).eq('id', id).select('id').maybeSingle()
    if (error) throw new Error(traduzErro(error.message))
    if (!data) throw new Error('Multa não encontrada (ou sem permissão).')
    return id
  }
  const { data, error } = await sb.from('multas').insert({ ...dados, empresa_id: empresaId, criado_por: autor }).select('id').single()
  if (error) throw new Error(traduzErro(error.message))
  return data.id as string
}

export async function excluirMulta(sb: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await sb.from('multas').delete().eq('id', id).select('id')
  if (error) throw new Error(traduzErro(error.message))
  if (!data?.length) throw new Error('Multa não encontrada (ou sem permissão).')
}

export interface ViaturaEntrada {
  placa: string
  modelo: string | null
  praca_id: string | null
  tecnico_id: string | null
  ativo: boolean
  observacoes: string | null
}

export async function salvarViatura(sb: SupabaseClient, empresaId: string, id: string | null, v: ViaturaEntrada): Promise<string> {
  if (!placaValida(v.placa)) throw new Error('Placa inválida (ex.: ABC-1D23).')
  const dados = {
    placa: normalizaPlaca(v.placa), modelo: v.modelo?.trim() || null, praca_id: v.praca_id || null,
    tecnico_id: v.tecnico_id || null, ativo: v.ativo, observacoes: v.observacoes?.trim() || null,
  }
  const q = id ? sb.from('viaturas').update(dados).eq('id', id) : sb.from('viaturas').insert({ ...dados, empresa_id: empresaId })
  const { data, error } = await q.select('id').maybeSingle()
  if (error) {
    if (/viaturas_empresa_id_placa_key|duplicate/.test(error.message)) throw new Error('Essa placa já está cadastrada.')
    throw new Error(traduzErro(error.message))
  }
  if (!data) throw new Error('Viatura não encontrada (ou sem permissão).')
  return data.id as string
}

export async function gerarTermo(sb: SupabaseClient, tecnicoId: string, multas: string[]): Promise<{ id: string; numero: number; token: string; total: number }> {
  if (!multas.length) throw new Error('Selecione pelo menos uma multa.')
  const { data, error } = await sb.rpc('gerar_termo_multa', { p_tecnico: tecnicoId, p_multas: multas })
  if (error) {
    if (semFuncao(error)) throw new Error('Falta aplicar a atualização 0047 do banco (multas).')
    throw new Error(traduzErro(error.message))
  }
  const r = data as { id: string; numero: number; token: string; total: unknown }
  return { ...r, total: n(r.total) }
}

export async function cancelarTermo(sb: SupabaseClient, termoId: string, motivo: string | null): Promise<void> {
  const { error } = await sb.rpc('cancelar_termo_multa', { p_termo: termoId, p_motivo: motivo })
  if (error) throw new Error(traduzErro(error.message))
}

export async function registrarEnvio(sb: SupabaseClient, termoId: string): Promise<void> {
  const { error } = await sb.rpc('registrar_envio_termo', { p_termo: termoId })
  if (error) throw new Error(traduzErro(error.message))
}

/* ------------------------------------------------------------------ público */

export interface ItemTermo {
  data: string
  hora: string | null
  local: string | null
  infracao: string
  auto: string | null
  placa: string
  modelo: string | null
  valor_multa: number
  valor_nao_indicacao: number
  outras_taxas: number
  total: number
}

/** Retorno de termo_multa_publico(token). */
export interface TermoPublico {
  numero: number
  emitido_em: string
  status: StatusTermo
  tecnico: { nome: string; cpf: string | null; tem_cpf: boolean; telefone: string | null }
  praca: { nome: string | null; uf: string | null }
  itens: ItemTermo[]
  total: number
  assinatura: {
    png: string | null
    assinado_em: string
    assinado_nome: string
    assinado_cpf: string | null
    ip: string | null
    dispositivo: string | null
    hash: string | null
  } | null
  eventos: EventoTermo[]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function buscarTermoPublico(sb: SupabaseClient, token: string): Promise<TermoPublico | null> {
  if (!UUID.test(token)) return null
  const { data, error } = await sb.rpc('termo_multa_publico', { p_token: token })
  if (error) {
    if (semFuncao(error)) return null
    throw new Error(traduzErro(error.message))
  }
  if (!data) return null
  const t = data as TermoPublico
  return {
    ...t,
    total: n(t.total),
    itens: t.itens.map((i) => ({ ...i, valor_multa: n(i.valor_multa), valor_nao_indicacao: n(i.valor_nao_indicacao), outras_taxas: n(i.outras_taxas), total: n(i.total) })),
  }
}

export async function marcarAberto(sb: SupabaseClient, token: string, ip: string | null, ua: string | null): Promise<void> {
  if (!UUID.test(token)) return
  await sb.rpc('termo_multa_aberto', { p_token: token, p_ip: ip, p_ua: ua })
}

export interface AssinaturaTermo {
  token: string
  nome: string
  cpf: string
  png: string
  ip: string | null
  ua: string | null
}

export function validaAssinaturaTermo(a: AssinaturaTermo): string | null {
  if (!UUID.test(a.token)) return 'Link inválido.'
  const nome = a.nome.trim().replace(/\s+/g, ' ')
  if (nome.length < 5 || !nome.includes(' ')) return 'Informe seu nome completo.'
  if (nome.length > 120) return 'Nome muito longo.'
  if (!cpfValido(a.cpf)) return 'CPF inválido. Confira os números.'
  if (!a.png.startsWith('data:image/png;base64,') || a.png.length < 200) return 'Faça a assinatura no quadro.'
  if (a.png.length > 400 * 1024) return 'Assinatura muito grande. Limpe e assine de novo.'
  return null
}

export async function assinarTermo(sb: SupabaseClient, a: AssinaturaTermo): Promise<{ assinado_em: string }> {
  const erro = validaAssinaturaTermo(a)
  if (erro) throw new Error(erro)
  const { data, error } = await sb.rpc('assinar_termo_multa', {
    p_token: a.token, p_nome: a.nome.trim(), p_cpf: a.cpf, p_png: a.png, p_ip: a.ip, p_ua: a.ua,
  })
  if (error) {
    if (semFuncao(error)) throw new Error('Assinatura ainda não disponível. Avise a empresa.')
    throw new Error(traduzErro(error.message))
  }
  return { assinado_em: (data as { assinado_em: string }).assinado_em }
}
