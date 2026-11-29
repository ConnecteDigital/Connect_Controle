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
