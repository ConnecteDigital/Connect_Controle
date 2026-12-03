import type { SupabaseClient } from '@supabase/supabase-js'
import type { PagamentoLinha, StatusPagamento } from '@/lib/types'
import { semFuncao } from './config'
export type { DadosOsSite } from './config'
import { traduzErro } from './chamados'

/* =====================================================================
   OS virtual (migration 0010): o documento da OS que o cliente abre pelo
   link /assinar/<token> e assina com o dedo. Tudo vem da RPC os_publica
   (security definer, só com o token) — o anon não lê tabela nenhuma.
   ===================================================================== */

export interface CabecalhoOS {
  marca: string
  marca_curta: string | null
  cor: string | null
  logo_url: string | null
  praca: string | null
  praca_uf?: string | null
  /** zona do chamado (Rio: Zona Norte…) — vai no Fornecedor */
  praca_zona?: string | null
  telefone_site: string | null
  razao: string
  cnpj: string | null
  endereco: string | null
  telefones: string | null
  email: string | null
  site: string | null
  rodape: string | null
}

export interface ItemDocumentoOS {
  descricao: string
  quantidade: number
  unidade: string
  valor_unitario: number
  total: number
  ordem: number
}

export interface AssinaturaOS {
  assinado_em: string
  assinado_nome: string
  assinado_documento: string | null
  /** data URL image/png */
  png: string | null
}

/** Retorno de os_publica(token). */
export interface DocumentoOSDados {
  numero: string
  /** yyyy-mm-dd */
  data_execucao: string
  emitida_em: string
  cabecalho: CabecalhoOS
  cliente: {
    nome: string | null
    contato: string | null
    telefone: string | null
    cpf_cnpj: string | null
    endereco: string | null
    cep: string | null
  }
  responsavel: { tecnico: string | null; equipe: string | null; atendente?: string | null }
  itens: ItemDocumentoOS[]
  subtotal: number
  desconto: number
  total: number
  dados_pagamento: string | null
  pagamentos: PagamentoLinha[]
  status_pagamento: StatusPagamento
  valor_pago: number
  garantia: string | null
  assinada: boolean
  assinatura: AssinaturaOS | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function tokenValido(token: string): boolean {
  return UUID.test(token)
}

/** Documento da OS pelo token. null = link inválido (ou 0010 não aplicada). */
export async function buscarOsPublica(sb: SupabaseClient, token: string): Promise<DocumentoOSDados | null> {
  if (!tokenValido(token)) return null
  const { data, error } = await sb.rpc('os_publica', { p_token: token })
  if (error) {
    if (semFuncao(error)) return null
    throw new Error(traduzErro(error.message))
  }
  return (data as DocumentoOSDados | null) ?? null
}

/** Para a tela interna: o token público da OS (a RLS decide se o usuário vê). */
export async function tokenDaOs(sb: SupabaseClient, osId: string): Promise<string | null> {
  if (!tokenValido(osId)) return null
  const { data, error } = await sb.from('ordens_servico').select('token_publico').eq('id', osId).maybeSingle()
  if (error) {
    if (/token_publico/.test(error.message)) throw new Error('Falta aplicar a atualização 0010 do banco (OS virtual). Peça ao suporte.')
    throw new Error(traduzErro(error.message))
  }
  return (data?.token_publico as string | undefined) ?? null
}

export const PNG_PREFIXO = 'data:image/png;base64,'
export const PNG_MAX = 400 * 1024

export interface AssinaturaEntrada {
  token: string
  nome: string
  documento?: string | null
  png: string
  ip?: string | null
}

export function validaAssinatura(e: AssinaturaEntrada): string | null {
  if (!tokenValido(e.token)) return 'Link de assinatura inválido.'
  const nome = e.nome.trim().replace(/\s+/g, ' ')
  if (nome.length < 3) return 'Informe o nome completo de quem assina.'
  if (nome.length > 120) return 'Nome muito longo.'
  if ((e.documento ?? '').trim().length > 30) return 'CPF/CNPJ inválido.'
  if (!e.png.startsWith(PNG_PREFIXO) || e.png.length < 200) return 'Faça a assinatura no quadro.'
  if (e.png.length > PNG_MAX) return 'Assinatura muito grande. Limpe e assine de novo.'
  return null
}

export async function assinarOs(sb: SupabaseClient, e: AssinaturaEntrada): Promise<{ assinado_em: string }> {
  const erro = validaAssinatura(e)
  if (erro) throw new Error(erro)
  const { data, error } = await sb.rpc('assinar_os', {
    p_token: e.token,
    p_nome: e.nome.trim(),
    p_documento: e.documento?.trim() || null,
    p_png: e.png,
    p_ip: e.ip ?? null,
  })
  if (error) {
    if (semFuncao(error)) throw new Error('Assinatura ainda não disponível. Avise a empresa.')
    throw new Error(traduzErro(error.message))
  }
  return { assinado_em: (data as { assinado_em: string }).assinado_em }
}
