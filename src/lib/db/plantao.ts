import type { SupabaseClient } from '@supabase/supabase-js'
import { semFuncao } from './config'
import { traduzErro } from './chamados'

/* =====================================================================
   Plantão de fim de semana das atendentes (migration 0048). Entra só o
   chamado PEGO no sábado ou domingo (data do contato); o serviço pode ser
   feito depois. Pegou na sexta e agendou pro sábado: não entra.
   ===================================================================== */

export interface ChamadoPlantao {
  chamado_id: string
  numero: string | null
  data_contato: string
  /** sábado do fim de semana (yyyy-mm-dd) */
  fim_de_semana: string
  praca: string | null
  atendente_id: string | null
  atendente: string
  cliente: string | null
  problema: string | null
  status: string
  feito: boolean
  data_execucao: string | null
  faturado: number
}

export async function chamadosPlantao(sb: SupabaseClient, inicio: string, fim: string): Promise<ChamadoPlantao[]> {
  const { data, error } = await sb.rpc('plantao_fim_de_semana', { p_inicio: inicio, p_fim: fim })
  if (error) {
    if (semFuncao(error)) return []
    throw new Error(traduzErro(error.message))
  }
  return ((data ?? []) as ChamadoPlantao[]).map((c) => ({ ...c, feito: !!c.feito, faturado: Number(c.faturado ?? 0) || 0 }))
}
