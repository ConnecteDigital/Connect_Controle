import type { SupabaseClient } from '@supabase/supabase-js'
import type { OsItem, PagamentoLinha } from '@/lib/types'
import { descricaoDaOs, mascaraDoc } from '@/lib/nfse/regras'

/** Colunas de nfse_config que podem ser lidas (o certificado cifrado não). */
const COLUNAS_CONFIG = 'empresa_id,ambiente,cnpj,razao_social,inscricao_municipal,fone,email,cep,logradouro,numero,bairro,cidade,uf,ibge,op_simp_nac,reg_ap_trib_sn,reg_esp_trib,p_tot_trib_sn,ctribnac,cnbs,aliquota_iss,ibge_retencao,reter_iss,serie,cert_titular,cert_cnpj,cert_validade,cert_enviado_em,updated_at'

export interface ConfigNota {
  empresa_id: string
  ambiente: 'homologacao' | 'producao'
  cnpj: string
  razao_social: string
  fone: string | null
  email: string | null
  cep: string | null
  logradouro: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  ibge: string
  op_simp_nac: number
  reg_ap_trib_sn: number
  reg_esp_trib: number
  p_tot_trib_sn: number
  ctribnac: string
  cnbs: string
  aliquota_iss: number
  ibge_retencao: string | null
  /** 'nunca': toda nota sai sem retenção (orientação do contador); 'prefeitura': segue a regra dela */
  reter_iss: 'nunca' | 'prefeitura'
  serie: string
  cert_titular: string | null
  cert_cnpj: string | null
  cert_validade: string | null
  cert_enviado_em: string | null
}

export async function carregarConfigNota(sb: SupabaseClient): Promise<ConfigNota | null> {
  const { data, error } = await sb.from('nfse_config').select(COLUNAS_CONFIG).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const d = data as Record<string, unknown>
  return { ...(d as unknown as ConfigNota), aliquota_iss: Number(d.aliquota_iss), p_tot_trib_sn: Number(d.p_tot_trib_sn) }
}

/** Situação do certificado, para as telas. */
export function situacaoCertificado(c: ConfigNota | null, agora = new Date()): 'sem' | 'vencido' | 'vencendo' | 'ok' {
  if (!c?.cert_validade) return 'sem'
  const v = new Date(c.cert_validade).getTime()
  if (v < agora.getTime()) return 'vencido'
  if (v - agora.getTime() < 30 * 86400_000) return 'vencendo'
  return 'ok'
}

export interface TomadorForm {
  doc: string
  nome: string
  cep: string
  logradouro: string
  numero: string
  complemento: string
  bairro: string
  cidade: string
  uf: string
  email: string
}

export interface FormNota {
  tomador: TomadorForm
  descricao: string
  local_cidade: string
  local_uf: string
}

export interface OsParaNota {
  os_id: string
  numero: string
  data_execucao: string
  total: number
  cliente: string | null
  problema: string | null
  form: FormNota
}

/** OS com o que precisa para a nota: itens, pagamento, cliente e endereço do serviço. */
export async function osParaNota(sb: SupabaseClient, osId: string): Promise<OsParaNota> {
  const { data, error } = await sb
    .from('ordens_servico')
    .select('id,numero,data_execucao,total,desconto,pagamentos,garantia, itens:os_itens(descricao,quantidade,unidade,valor_unitario,total,ordem), chamado:chamados!inner(nome_contato,problema,cep,logradouro,numero_endereco,complemento,bairro,cidade,uf,cliente:clientes(nome,cpf_cnpj,email,cep,logradouro,numero,complemento,bairro,cidade,uf))')
    .eq('id', osId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('OS não encontrada.')
  type Cli = { nome: string | null; cpf_cnpj: string | null; email: string | null; cep: string | null; logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null; cidade: string | null; uf: string | null }
  const o = data as unknown as {
    id: string; numero: string; data_execucao: string; total: unknown; desconto: unknown; pagamentos: PagamentoLinha[] | null; garantia: string | null
    itens: (Pick<OsItem, 'descricao' | 'unidade'> & { quantidade: unknown; valor_unitario: unknown; total: unknown; ordem: number })[] | null
    chamado: { nome_contato: string | null; problema: string | null; cep: string | null; logradouro: string | null; numero_endereco: string | null; complemento: string | null; bairro: string | null; cidade: string | null; uf: string | null; cliente: Cli | null }
  }
  const ch = o.chamado
  const cli = ch.cliente
  const itens = [...(o.itens ?? [])].sort((a, b) => a.ordem - b.ordem).map((i) => ({
    descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade), valor_unitario: Number(i.valor_unitario), total: Number(i.total),
  }))
  const total = Number(o.total)
  const descricao = descricaoDaOs({
    itens, desconto: Number(o.desconto), total, garantia: o.garantia,
    pagamentos: (o.pagamentos ?? []).map((p) => ({ ...p, valor: Number(p.valor) })),
  })
  // endereço do serviço (chamado) é o padrão; o do cadastro completa o que faltar
  const end = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim() || (b ?? '').trim()
  return {
    os_id: o.id,
    numero: o.numero,
    data_execucao: o.data_execucao,
    total,
    cliente: cli?.nome ?? ch.nome_contato,
    problema: ch.problema,
    form: {
      tomador: {
        doc: mascaraDoc(cli?.cpf_cnpj ?? ''),
        nome: (cli?.nome ?? ch.nome_contato ?? '').trim(),
        cep: end(ch.cep, cli?.cep),
        logradouro: end(ch.logradouro, cli?.logradouro),
        numero: end(ch.numero_endereco, cli?.numero),
        complemento: end(ch.complemento, cli?.complemento),
        bairro: end(ch.bairro, cli?.bairro),
        cidade: end(ch.cidade, cli?.cidade),
        uf: end(ch.uf, cli?.uf),
        email: (cli?.email ?? '').trim(),
      },
      descricao,
      local_cidade: (ch.cidade ?? '').trim(),
      local_uf: (ch.uf ?? '').trim(),
    },
  }
}

export interface NotaEmitida {
  id: string
  os_id: string
  status: 'rascunho' | 'processando' | 'emitida' | 'erro' | 'cancelada'
  ambiente: 'homologacao' | 'producao'
  numero: string | null
  chave_acesso: string | null
  serie: string | null
  numero_dps: number | null
  valor: number
  valor_iss: number
  valor_liquido: number | null
  iss_retido: boolean
  tomador_nome: string | null
  tomador_doc: string | null
  local_nome: string | null
  descricao: string | null
  mensagem: string | null
  emitida_em: string | null
  created_at: string
}

export async function notasDaOs(sb: SupabaseClient, osId: string): Promise<NotaEmitida[]> {
  const { data, error } = await sb
    .from('notas_fiscais')
    .select('id,os_id,status,ambiente,numero,chave_acesso,serie,numero_dps,valor,valor_iss,valor_liquido,iss_retido,tomador_nome,tomador_doc,local_nome,descricao,mensagem,emitida_em,created_at')
    .eq('os_id', osId)
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Record<string, unknown>[]).map((n) => ({
    ...(n as unknown as NotaEmitida),
    valor: Number(n.valor), valor_iss: Number(n.valor_iss), valor_liquido: n.valor_liquido == null ? null : Number(n.valor_liquido),
  }))
}
