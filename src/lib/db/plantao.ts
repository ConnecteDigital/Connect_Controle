import type { SupabaseClient } from '@supabase/supabase-js'
import { semFuncao } from './config'
import { traduzErro } from './chamados'

/* =====================================================================
   Plantão de fim de semana das atendentes (migrations 0048–0051). Entra
   todo chamado PEGO no sábado ou domingo que virou serviço já pago, não
   importa quando foi feito ou pago. Pagamento pendente não entra; pegou
   na sexta: não entra. Uma linha por chamado pego.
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
  /** virou serviço e o cliente já pagou */
  feito: boolean
  os_numeros: string | null
  tecnico: string | null
  data_execucao: string | null
  /** último pagamento (null = ainda tem parte a receber) */
  pago_em: string | null
  formas: string | null
  faturado: number
  /** OS feita mas não entra: "pagamento pendente" */
  fora_motivo: string | null
  fora_valor: number
}

export async function chamadosPlantao(sb: SupabaseClient, inicio: string, fim: string): Promise<ChamadoPlantao[]> {
  const { data, error } = await sb.rpc('plantao_fim_de_semana', { p_inicio: inicio, p_fim: fim })
  if (error) {
    if (semFuncao(error)) return []
    throw new Error(traduzErro(error.message))
  }
  return ((data ?? []) as ChamadoPlantao[]).map((c) => ({ ...c, feito: !!c.feito, faturado: Number(c.faturado ?? 0) || 0, fora_valor: Number(c.fora_valor ?? 0) || 0 }))
}
