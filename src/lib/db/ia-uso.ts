import type { SupabaseClient } from '@supabase/supabase-js'
import { limpaCampos, type LinhaUsoIA } from '@/lib/domain/ia-uso'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface UsoIAEntrada {
  id: string
  sugerido: unknown
  final: unknown
}

/**
 * Chamado/OS salvo depois da IA: guarda o formulário logo depois da IA e o
 * que foi salvo. Nunca atrapalha o salvamento (erro só vai para o log).
 */
export async function ligarUsoIA(sb: SupabaseClient, uso: UsoIAEntrada | null | undefined, chamadoId: string): Promise<void> {
  if (!uso || typeof uso.id !== 'string' || !UUID.test(uso.id)) return
  const { error } = await sb.from('ia_uso')
    .update({ chamado_id: chamadoId, sugerido: limpaCampos(uso.sugerido), final: limpaCampos(uso.final), salvo_em: new Date().toISOString() })
    .eq('id', uso.id)
  if (error) console.error('[ia] ligar uso', error.message)
}

/** Usos da IA no período (datas de São Paulo), mais novos primeiro. Só o master vê de todos (RLS). */
export async function carregarUsoIA(sb: SupabaseClient, f: { inicio: string; fim: string }): Promise<LinhaUsoIA[]> {
  const fimMais1 = new Date(`${f.fim}T12:00:00Z`)
  fimMais1.setUTCDate(fimMais1.getUTCDate() + 1)
  const { data, error } = await sb.from('ia_uso')
    .select('id, criado_em, tipo, origem, ok, erro, segundos, tokens_entrada, tokens_saida, custo_usd, usuario_id, chamado_id, sugerido, final, usuario:profiles(nome), chamado:chamados(numero)')
    .gte('criado_em', `${f.inicio}T00:00:00-03:00`)
    .lt('criado_em', `${fimMais1.toISOString().slice(0, 10)}T00:00:00-03:00`)
    .order('criado_em', { ascending: false })
    .limit(3000)
  if (error) throw new Error(`Não consegui ler o uso da IA: ${error.message}`)
  type Bruta = Omit<LinhaUsoIA, 'usuario_nome' | 'chamado_numero'> & { usuario: { nome: string } | null; chamado: { numero: string } | null }
  return ((data ?? []) as unknown as Bruta[]).map(({ usuario, chamado, ...l }) => ({
    ...l,
    custo_usd: Number(l.custo_usd) || 0,
    segundos: l.segundos == null ? null : Number(l.segundos),
    usuario_nome: usuario?.nome ?? null,
    chamado_numero: chamado?.numero ?? null,
  }))
}
