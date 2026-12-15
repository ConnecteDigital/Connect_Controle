import type { SupabaseClient } from '@supabase/supabase-js'
import { semFuncao } from './config'
import { traduzErro } from './chamados'

/* =====================================================================
   Plantão de fim de semana das atendentes (migrations 0048–0052). Entra
   todo chamado PEGO no sábado ou domingo que virou serviço, com o valor
   já pago (feito e pago quando for). Pago pela metade: entra a metade e o
   resto fica aguardando. Pegou na sexta: não entra. Uma linha por chamado.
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
  /** virou serviço e o cliente já pagou (tudo ou parte) */
  feito: boolean
  os_numeros: string | null
  tecnico: string | null
  data_execucao: string | null
  /** último pagamento (null = ainda tem parte a receber) */
  pago_em: string | null
  formas: string | null
  /** parte já paga (valor da empresa) — é o que entra */
  faturado: number
  /** valor cheio das OS que entram (≠ faturado quando pago em parte) */
  valor_os: number
  /** "falta receber" quando parte (ou tudo) ainda não foi paga */
  fora_motivo: string | null
  fora_valor: number
}

export async function chamadosPlantao(sb: SupabaseClient, inicio: string, fim: string): Promise<ChamadoPlantao[]> {
  const { data, error } = await sb.rpc('plantao_fim_de_semana', { p_inicio: inicio, p_fim: fim })
  if (error) {
    if (semFuncao(error)) return []
    throw new Error(traduzErro(error.message))
  }
  return ((data ?? []) as ChamadoPlantao[]).map((c) => ({ ...c, feito: !!c.feito, faturado: Number(c.faturado ?? 0) || 0, fora_valor: Number(c.fora_valor ?? 0) || 0, valor_os: Number(c.valor_os ?? 0) || 0 }))
}
