import type { SupabaseClient } from '@supabase/supabase-js'
import type { Chamado, Cliente } from '@/lib/types'

export async function buscarClientes(sb: SupabaseClient, q: string, limite = 10): Promise<Cliente[]> {
  if (q.trim().length < 2) return []
  const { data, error } = await sb.rpc('buscar_clientes', { p_q: q, p_limite: limite })
  if (error) throw new Error(error.message)
  return data as Cliente[]
}

export async function listarClientes(sb: SupabaseClient, pagina = 0, porPagina = 50): Promise<Cliente[]> {
  const { data, error } = await sb
    .from('clientes')
    .select('*')
    .order('created_at', { ascending: false })
    .range(pagina * porPagina, pagina * porPagina + porPagina - 1)
  if (error) throw new Error(error.message)
  return data as Cliente[]
}

/** Ficha do cliente com todo o histórico (todas as praças e marcas). */
export async function obterCliente(sb: SupabaseClient, id: string): Promise<{ cliente: Cliente; chamados: Chamado[] } | null> {
  const [c, ch] = await Promise.all([
    sb.from('clientes').select('*').eq('id', id).maybeSingle(),
    sb.from('chamados').select('*').eq('cliente_id', id).is('excluido_em', null).order('created_at', { ascending: false }),
  ])
  if (c.error) throw new Error(c.error.message)
  if (!c.data) return null
  return { cliente: c.data as Cliente, chamados: (ch.data ?? []) as Chamado[] }
}

export type EdicaoCliente = Partial<Pick<Cliente,
  'nome' | 'telefone' | 'telefone2' | 'cpf_cnpj' | 'email' | 'cep' | 'logradouro' | 'numero' | 'complemento'
  | 'bairro' | 'cidade' | 'uf' | 'referencia' | 'negativado' | 'motivo_negativo' | 'observacoes'>>

export async function atualizarCliente(sb: SupabaseClient, id: string, campos: EdicaoCliente): Promise<Cliente> {
  const { data, error } = await sb.from('clientes').update(campos).eq('id', id).select('*').single()
  if (error) {
    if (error.message.includes('clientes_telefone_unico')) throw new Error('Já existe outro cliente com esse telefone.')
    throw new Error(error.message)
  }
  return data as Cliente
}

/* =====================================================================
   Tela de clientes (lista + painel). A leitura segue a RLS: clientes e
   chamados da empresa toda (igual à ficha antiga e a buscar_clientes).
   ===================================================================== */

export type FiltroClientes = 'todos' | 'negativados' | 'recorrentes'

export interface ClienteLinha extends Omit<Cliente, 'empresa_id' | 'telefone_norm'> {
  chamados_qtd: number
  /** data do último chamado (yyyy-mm-dd) */
  ultimo_contato: string | null
  /** nº da última OS do cliente (OS-0026) ou, sem OS, do último chamado (CH-0026) */
  ultimo_numero?: string | null
}

export interface ContagemClientes {
  todos: number | null
  negativados: number | null
  recorrentes: number | null
}

const semFuncao = (e: { code?: string; message: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function/i.test(e.message))

/**
 * Lista com nº de chamados e último contato. Usa a RPC listar_clientes
 * (migration 0003); sem ela, monta o mesmo resultado aqui (mais limitado:
 * "recorrentes" só olha os clientes carregados).
 */
export async function listarClientesResumo(sb: SupabaseClient, o: { q?: string; filtro?: FiltroClientes; limite?: number } = {}): Promise<ClienteLinha[]> {
  const filtro = o.filtro ?? 'todos'
  const limite = o.limite ?? 120
  const q = o.q?.trim() || null
  const r = await sb.rpc('listar_clientes', { p_q: q, p_filtro: filtro, p_limite: limite, p_offset: 0 })
  if (!r.error) return ((r.data ?? []) as ClienteLinha[]).map((c) => ({ ...c, chamados_qtd: Number(c.chamados_qtd) }))
  if (!semFuncao(r.error)) throw new Error(r.error.message)

  // plano B (sem a 0003)
  let clientes: Cliente[]
  if (q) {
    const [porNome, porBairro] = await Promise.all([
      q.length >= 2 ? buscarClientes(sb, q, 50) : Promise.resolve([] as Cliente[]),
      sb.from('clientes').select('*').ilike('bairro', `%${q.replace(/[%_,()]/g, ' ')}%`).limit(50),
    ])
    const vistos = new Set<string>()
    clientes = [...porNome, ...((porBairro.data ?? []) as Cliente[])].filter((c) => !vistos.has(c.id) && vistos.add(c.id))
  } else {
    let qb = sb.from('clientes').select('*').order('updated_at', { ascending: false }).limit(filtro === 'recorrentes' ? 300 : limite)
    if (filtro === 'negativados') qb = qb.eq('negativado', true)
    const { data, error } = await qb
    if (error) throw new Error(error.message)
    clientes = data as Cliente[]
  }
  if (filtro === 'negativados') clientes = clientes.filter((c) => c.negativado)

  const agg = new Map<string, { n: number; ultimo: string | null }>()
  const ids = clientes.map((c) => c.id)
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await sb.from('chamados').select('cliente_id,data_contato').in('cliente_id', ids.slice(i, i + 150)).is('excluido_em', null).limit(5000)
    for (const ch of (data ?? []) as { cliente_id: string; data_contato: string }[]) {
      const a = agg.get(ch.cliente_id) ?? { n: 0, ultimo: null }
      a.n++
      if (!a.ultimo || ch.data_contato > a.ultimo) a.ultimo = ch.data_contato
      agg.set(ch.cliente_id, a)
    }
  }
  return clientes
    .map((c) => ({ ...c, chamados_qtd: agg.get(c.id)?.n ?? 0, ultimo_contato: agg.get(c.id)?.ultimo ?? null }))
    .filter((c) => filtro !== 'recorrentes' || c.chamados_qtd >= 2)
    .sort((a, b) => (b.ultimo_contato ?? '').localeCompare(a.ultimo_contato ?? '') || b.created_at.localeCompare(a.created_at))
    .slice(0, limite)
}

/** Números dos chips. Sem a 0003, "recorrentes" fica sem número. */
export async function contarClientes(sb: SupabaseClient): Promise<ContagemClientes> {
  const r = await sb.rpc('contar_clientes')
  if (!r.error) {
    const l = (Array.isArray(r.data) ? r.data[0] : r.data) as Record<keyof ContagemClientes, number | string> | undefined
    return { todos: Number(l?.todos ?? 0), negativados: Number(l?.negativados ?? 0), recorrentes: Number(l?.recorrentes ?? 0) }
  }
  const [todos, neg] = await Promise.all([
    sb.from('clientes').select('id', { count: 'exact', head: true }),
    sb.from('clientes').select('id', { count: 'exact', head: true }).eq('negativado', true),
  ])
  return { todos: todos.count ?? null, negativados: neg.count ?? null, recorrentes: null }
}

export interface ChamadoDoCliente {
  id: string
  numero: string
  status: Chamado['status']
  data_contato: string
  problema: string | null
  bairro: string | null
  praca_id: string
  marca_id: string
  atendente_nome: string | null
  /** total da OS, quando houver */
  valor: number | null
}

export interface FichaCliente {
  cliente: Cliente
  chamados: ChamadoDoCliente[]
}

/** Ficha para o painel: cliente + histórico com o valor das OS. */
export async function fichaCliente(sb: SupabaseClient, id: string): Promise<FichaCliente | null> {
  const dados = await obterCliente(sb, id)
  if (!dados) return null
  const total = new Map<string, number>()
  if (dados.chamados.length) {
    const { data } = await sb.from('ordens_servico').select('chamado_id,total').in('chamado_id', dados.chamados.map((c) => c.id))
    for (const os of (data ?? []) as { chamado_id: string; total: number | string | null }[]) {
      total.set(os.chamado_id, (total.get(os.chamado_id) ?? 0) + Number(os.total ?? 0))
    }
  }
  return {
    cliente: dados.cliente,
    chamados: dados.chamados.map((c) => ({
      id: c.id, numero: c.numero, status: c.status, data_contato: c.data_contato, problema: c.problema, bairro: c.bairro,
      praca_id: c.praca_id, marca_id: c.marca_id, atendente_nome: c.atendente_nome,
      valor: total.get(c.id) ?? null,
    })),
  }
}
