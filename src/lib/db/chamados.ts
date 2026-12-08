import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  Chamado, Contexto, FichaTelefone, HistoricoChamado, NovoChamado, OrdemServico, OsItem, StatusChamado,
} from '@/lib/types'

export interface FiltroChamados {
  contexto: Contexto
  /** gestores: outra praça (null = todas as bases); ausente = a do contexto */
  praca_id?: string | null
  /** gestores: outra marca (null = todas); ausente = a do contexto */
  marca_id?: string | null
  /** yyyy-mm-dd; padrão: sem limite */
  de?: string
  ate?: string
  status?: StatusChamado[]
  /** visitas a partir deste dia (yyyy-mm-dd), sem olhar a data do contato */
  agendadoDe?: string
  busca?: string
  limite?: number
}

function filtroBusca(busca?: string): string | null {
  if (!busca?.trim()) return null
  const b = busca.trim().replace(/[%,()]/g, ' ')
  const digitos = b.replace(/\D/g, '')
  const ors = [`nome_contato.ilike.%${b}%`, `numero.ilike.%${b}%`, `bairro.ilike.%${b}%`]
  if (digitos.length >= 4) ors.push(`telefone_norm.like.%${digitos}%`)
  return ors.join(',')
}

/** Lista do contexto (praça × marca), mais recentes primeiro. */
export async function listarChamados(sb: SupabaseClient, f: FiltroChamados): Promise<Chamado[]> {
  const praca = f.praca_id !== undefined ? f.praca_id : f.contexto.praca_id
  const marca = f.marca_id !== undefined ? f.marca_id : f.contexto.marca_id
  let q = sb
    .from('chamados')
    .select('*')
    .is('excluido_em', null)
    .order('data_contato', { ascending: false })
    .order('hora_contato', { ascending: false })
    .limit(f.limite ?? 200)
  if (praca) q = q.eq('praca_id', praca)
  if (marca) q = q.eq('marca_id', marca)
  if (f.de) q = q.gte('data_contato', f.de)
  if (f.ate) q = q.lte('data_contato', f.ate)
  if (f.status?.length) q = q.in('status', f.status)
  if (f.agendadoDe) q = q.gte('agendado_data', f.agendadoDe)
  const ors = filtroBusca(f.busca)
  if (ors) q = q.or(ors)
  if (!marca) {
    const r = await q
    if (r.error) throw new Error(r.error.message)
    return r.data as Chamado[]
  }
  // importados sem marca definida aparecem nas duas marcas da praça
  let pendentes = sb
    .from('chamados')
    .select('*')
    .neq('marca_id', marca)
    .eq('marca_a_confirmar', true)
    .is('excluido_em', null)
    .limit(200)
  if (praca) pendentes = pendentes.eq('praca_id', praca)
  if (f.de) pendentes = pendentes.gte('data_contato', f.de)
  if (f.ate) pendentes = pendentes.lte('data_contato', f.ate)
  if (f.status?.length) pendentes = pendentes.in('status', f.status)
  if (ors) pendentes = pendentes.or(ors)
  const [r, p] = await Promise.all([q, pendentes])
  if (r.error) throw new Error(r.error.message)
  const lista = r.data as Chamado[]
  // coluna nova: se a migração ainda não rodou, segue sem os pendentes
  if (!p.error && p.data?.length) {
    lista.push(...(p.data as Chamado[]))
    lista.sort((a, b) => (b.data_contato + b.hora_contato).localeCompare(a.data_contato + a.hora_contato))
  }
  return lista
}

/** Agenda do contexto: agendados de um intervalo, por data/hora. */
export async function agenda(sb: SupabaseClient, contexto: Contexto, de: string, ate: string): Promise<Chamado[]> {
  const { data, error } = await sb
    .from('chamados')
    .select('*')
    .eq('praca_id', contexto.praca_id)
    .eq('marca_id', contexto.marca_id)
    .is('excluido_em', null)
    .gte('agendado_data', de)
    .lte('agendado_data', ate)
    .in('status', ['agendado', 'no_local', 'executado'])
    .order('agendado_data')
    .order('agendado_hora', { nullsFirst: false })
  if (error) throw new Error(error.message)
  return data as Chamado[]
}

export interface ChamadoCompleto {
  chamado: Chamado
  historico: HistoricoChamado[]
  os: (OrdemServico & { itens: OsItem[] }) | null
}

export async function obterChamado(sb: SupabaseClient, id: string): Promise<ChamadoCompleto | null> {
  const [ch, hist, os] = await Promise.all([
    sb.from('chamados').select('*').eq('id', id).maybeSingle(),
    sb.from('chamado_historico').select('*').eq('chamado_id', id).order('created_at'),
    sb.from('ordens_servico').select('*, itens:os_itens(*)').eq('chamado_id', id).maybeSingle(),
  ])
  if (ch.error) throw new Error(ch.error.message)
  if (!ch.data) return null
  const osData = os.data as (OrdemServico & { itens: OsItem[] }) | null
  if (osData) osData.itens = [...(osData.itens ?? [])].sort((a, b) => a.ordem - b.ordem)
  return {
    chamado: ch.data as Chamado,
    historico: (hist.data ?? []) as HistoricoChamado[],
    os: osData,
  }
}

export async function criarChamado(sb: SupabaseClient, novo: NovoChamado): Promise<Chamado> {
  const { data, error } = await sb.rpc('criar_chamado', { p: novo })
  if (error) throw new Error(traduzErro(error.message))
  return data as Chamado
}

/** Campos que a tela pode editar no chamado (o resto é do banco). */
export type EdicaoChamado = Partial<Pick<Chamado,
  | 'canal' | 'data_contato' | 'hora_contato' | 'turno' | 'turno_manual' | 'nome_contato' | 'telefone'
  | 'cep' | 'logradouro' | 'numero_endereco' | 'complemento' | 'bairro' | 'cidade' | 'uf' | 'referencia'
  | 'regiao_id' | 'regiao_manual' | 'problema' | 'status' | 'motivo_id' | 'motivo_obs' | 'agendado_data'
  | 'agendado_hora' | 'tecnico_id' | 'tecnico2_id' | 'valor_orcamento' | 'parceiro' | 'valor_terceirizado' | 'percentual_terceirizado'
  | 'observacoes' | 'pos_venda' | 'localizacao' | 'via_ia'
  | 'cliente_id' | 'praca_id' | 'marca_id' | 'marca_a_confirmar' | 'retorno' | 'retorno_de'>>

export async function atualizarChamado(sb: SupabaseClient, id: string, campos: EdicaoChamado): Promise<Chamado> {
  const { data, error } = await sb.from('chamados').update(campos).eq('id', id).select('*').single()
  if (error) throw new Error(traduzErro(error.message))
  return data as Chamado
}

export async function excluirChamado(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.rpc('excluir_chamado', { p_id: id })
  if (error) throw new Error(traduzErro(error.message))
}

export async function desmarcarRomaneio(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('chamados').update({ romaneio_enviado_em: null }).eq('id', id)
  if (error) throw new Error(error.message)
}

export async function marcarRomaneioEnviado(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('chamados').update({ romaneio_enviado_em: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
}

/** Detecção de duplicado: cliente + últimos chamados em qualquer praça/marca. */
export async function buscarPorTelefone(sb: SupabaseClient, telefone: string): Promise<FichaTelefone> {
  const { data, error } = await sb.rpc('buscar_por_telefone', { p_telefone: telefone })
  if (error) throw new Error(error.message)
  return data as FichaTelefone
}

/** Mensagens do banco em português de gente. */
export function traduzErro(msg: string): string {
  if (msg.includes('chamados_site_fk')) return 'Essa marca não atende nessa praça.'
  if (msg.includes('chamados_agendado_tem_data') || msg.includes('agendado precisa de data')) return 'Informe a data do agendamento.'
  if (msg.includes('row-level security')) return 'Você não tem permissão para isso.'
  if (msg.includes('ordens_servico_chamado_id_key')) return 'Esse chamado já tem ordem de serviço.'
  return msg
}
