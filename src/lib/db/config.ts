import type { SupabaseClient } from '@supabase/supabase-js'
import type { Empresa, HorarioComercial, Marca, Papel, Praca, Profile, Site } from '@/lib/types'
import { traduzErro } from './chamados'

/* =====================================================================
   Configurações (só master): usuários, marcas, praças/sites, horário
   comercial e modelo do romaneio. A RLS confere tudo (sou_gestor()).
   ===================================================================== */

export interface Usuario extends Pick<Profile, 'id' | 'nome' | 'papel' | 'ativo'> {
  email: string | null
  ultimo_acesso: string | null
}

/** RPC ainda não aplicada no banco (migration 0003). */
export function semFuncao(e: { code?: string; message: string } | null): boolean {
  return !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function/i.test(e.message))
}

/** Usuários da empresa. Com a 0003 aplicada traz e-mail e último acesso. */
export async function listarUsuarios(sb: SupabaseClient): Promise<{ usuarios: Usuario[]; comEmail: boolean }> {
  const r = await sb.rpc('usuarios_da_empresa')
  if (!r.error) return { usuarios: (r.data ?? []) as Usuario[], comEmail: true }
  if (!semFuncao(r.error)) throw new Error(traduzErro(r.error.message))
  const { data, error } = await sb.from('profiles').select('id,nome,papel,ativo').order('ativo', { ascending: false }).order('nome')
  if (error) throw new Error(traduzErro(error.message))
  return { usuarios: ((data ?? []) as Usuario[]).map((u) => ({ ...u, email: null, ultimo_acesso: null })), comEmail: false }
}

export async function atualizarUsuario(sb: SupabaseClient, id: string, campos: Partial<{ nome: string; papel: Papel; ativo: boolean }>): Promise<void> {
  if (campos.nome !== undefined && !campos.nome.trim()) throw new Error('Informe o nome.')
  const { data, error } = await sb.from('profiles').update(campos).eq('id', id).select('id,papel,ativo').maybeSingle()
  if (error) throw new Error(traduzErro(error.message))
  if (!data) throw new Error('Você não tem permissão para isso.')
  // o trigger _profiles_guard desfaz em silêncio o que não é permitido
  if ((campos.papel && data.papel !== campos.papel) || (campos.ativo !== undefined && data.ativo !== campos.ativo)) {
    throw new Error('Só o master pode trocar papel ou ativar/desativar usuários.')
  }
}

export async function vincularUsuario(sb: SupabaseClient, email: string, nome: string, papel: Papel): Promise<string> {
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Informe um e-mail válido.')
  const { data, error } = await sb.rpc('vincular_usuario', { p_email: email.trim(), p_nome: nome.trim(), p_papel: papel })
  if (semFuncao(error)) throw new Error('Falta aplicar a atualização 0003 do banco (função vincular_usuario). Peça ao suporte.')
  if (error) throw new Error(traduzErro(error.message))
  return data as string
}

/* ------------------------------------------------------------------ rede */

/** Cabeçalho da OS (impressa/virtual) de cada site — sites.dados_os, migration 0010. */
export interface DadosOsSite {
  razao?: string
  cnpj?: string
  endereco?: string
  telefones?: string
  email?: string
  site?: string
  rodape?: string
}
export type CampoDadosOs = keyof DadosOsSite
export const CAMPOS_DADOS_OS: CampoDadosOs[] = ['razao', 'cnpj', 'endereco', 'telefones', 'email', 'site', 'rodape']

/** Site com o cabeçalho da OS (ausente enquanto a 0010 não for aplicada). */
export type SiteConfig = Site & { dados_os?: DadosOsSite | null }

export interface Rede {
  marcas: Marca[]
  pracas: Praca[]
  sites: SiteConfig[]
}

/** Marcas, praças e sites (inclusive inativos). */
export async function carregarRede(sb: SupabaseClient): Promise<Rede> {
  const [marcas, pracas, sites] = await Promise.all([
    sb.from('marcas').select('*').order('ordem'),
    sb.from('pracas').select('*').order('ordem'),
    sb.from('sites').select('*'),
  ])
  for (const r of [marcas, pracas, sites]) if (r.error) throw new Error(traduzErro(r.error.message))
  return { marcas: marcas.data as Marca[], pracas: pracas.data as Praca[], sites: sites.data as SiteConfig[] }
}

const HEX = /^#[0-9a-f]{6}$/i

export async function atualizarMarca(sb: SupabaseClient, id: string, campos: Partial<Pick<Marca, 'nome' | 'nome_curto' | 'cor'>>): Promise<void> {
  if (campos.nome !== undefined && !campos.nome.trim()) throw new Error('Informe o nome da marca.')
  if (campos.nome_curto !== undefined && !campos.nome_curto.trim()) throw new Error('Informe o nome curto.')
  if (campos.cor && !HEX.test(campos.cor)) throw new Error('Cor inválida.')
  const limpo = Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))
  const { data, error } = await sb.from('marcas').update(limpo).eq('id', id).select('id').maybeSingle()
  if (error) throw new Error(error.message.includes('marcas_empresa_id_nome_key') ? 'Já existe uma marca com esse nome.' : traduzErro(error.message))
  if (!data) throw new Error('Você não tem permissão para isso.')
}

export async function atualizarPraca(sb: SupabaseClient, id: string, campos: Partial<Pick<Praca, 'nome' | 'uf' | 'cidades'>>): Promise<void> {
  if (campos.nome !== undefined && !campos.nome.trim()) throw new Error('Informe o nome da praça.')
  const limpo: Record<string, unknown> = { ...campos }
  if (campos.nome !== undefined) limpo.nome = campos.nome.trim()
  if (campos.uf !== undefined) limpo.uf = campos.uf?.trim().toUpperCase().slice(0, 2) || null
  if (campos.cidades) limpo.cidades = [...new Set(campos.cidades.map((c) => c.trim()).filter(Boolean))]
  const { data, error } = await sb.from('pracas').update(limpo).eq('id', id).select('id').maybeSingle()
  if (error) throw new Error(error.message.includes('pracas_empresa_id_nome_key') ? 'Já existe uma praça com esse nome.' : traduzErro(error.message))
  if (!data) throw new Error('Você não tem permissão para isso.')
}

export async function atualizarSite(sb: SupabaseClient, id: string, campos: Partial<Pick<Site, 'telefone' | 'url' | 'ativo'>>): Promise<void> {
  const limpo: Record<string, unknown> = { ...campos }
  if (campos.telefone !== undefined) limpo.telefone = campos.telefone?.trim() || null
  if (campos.url !== undefined) limpo.url = campos.url?.trim() || null
  const { data, error } = await sb.from('sites').update(limpo).eq('id', id).select('id').maybeSingle()
  if (error) throw new Error(traduzErro(error.message))
  if (!data) throw new Error('Você não tem permissão para isso.')
}

/** Troca um campo do cabeçalho da OS do site (mantém os outros). Vazio apaga. */
export async function atualizarDadosOs(sb: SupabaseClient, id: string, campo: CampoDadosOs, valor: string): Promise<DadosOsSite> {
  if (!CAMPOS_DADOS_OS.includes(campo)) throw new Error('Campo inválido.')
  const v = valor.replace(/\s+/g, ' ').trim()
  if (v.length > 240) throw new Error('Texto muito longo (máx. 240 caracteres).')
  if (campo === 'email' && v && !/^\S+@\S+\.\S+$/.test(v)) throw new Error('Informe um e-mail válido.')
  const atual = await sb.from('sites').select('dados_os').eq('id', id).maybeSingle()
  if (atual.error) {
    if (/dados_os/.test(atual.error.message)) throw new Error('Falta aplicar a atualização 0010 do banco (OS virtual). Peça ao suporte.')
    throw new Error(traduzErro(atual.error.message))
  }
  if (!atual.data) throw new Error('Site não encontrado.')
  const dados: DadosOsSite = { ...((atual.data.dados_os ?? {}) as DadosOsSite) }
  if (v) dados[campo] = v
  else delete dados[campo]
  const { data, error } = await sb.from('sites').update({ dados_os: dados }).eq('id', id).select('dados_os').maybeSingle()
  if (error) throw new Error(traduzErro(error.message))
  if (!data) throw new Error('Você não tem permissão para isso.')
  return data.dados_os as DadosOsSite
}

/* ------------------------------------------------------------------ empresa */

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/

export function validaHorario(h: HorarioComercial): string | null {
  if (!h.dias.length) return 'Escolha pelo menos um dia de atendimento comercial.'
  if (h.dias.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) return 'Dia da semana inválido.'
  if (!HORA.test(h.inicio) || !HORA.test(h.fim)) return 'Horário inválido (use 08:00).'
  if (h.inicio >= h.fim) return 'O fim precisa ser depois do início.'
  return null
}

/** Grava chaves em empresas.config sem perder as outras. */
export async function salvarConfig(sb: SupabaseClient, empresaId: string, mudar: Partial<Empresa['config']>): Promise<Empresa['config']> {
  const atual = await sb.from('empresas').select('config').eq('id', empresaId).single()
  if (atual.error) throw new Error(traduzErro(atual.error.message))
  const config = { ...((atual.data?.config ?? {}) as Empresa['config']), ...mudar }
  for (const [k, v] of Object.entries(mudar)) if (v === undefined || v === null) delete config[k]
  const { data, error } = await sb.from('empresas').update({ config }).eq('id', empresaId).select('config').maybeSingle()
  if (error) throw new Error(traduzErro(error.message))
  if (!data) throw new Error('Você não tem permissão para isso.')
  return data.config as Empresa['config']
}
