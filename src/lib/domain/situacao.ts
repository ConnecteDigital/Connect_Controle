import type { StatusChamado } from '@/lib/types'

/**
 * Situação do chamado como a atendente enxerga (filtros da lista):
 *   Chamado · Orçamento · Agendado · Aprovado · Recusado (+ Terceirizado).
 * "Recusado" = não fechou: tem motivo de recusa (o status guarda em que
 * ponto parou: chamado, orçamento, foi ao local) ou foi cancelado.
 */
export type SituacaoChamado = 'chamado' | 'orcamento' | 'agendado' | 'aprovado' | 'recusado' | 'terceirizado'

export const SITUACOES_CHAMADO: { v: SituacaoChamado; l: string; cor: string }[] = [
  { v: 'chamado', l: 'Chamado', cor: 'var(--st-chamado)' },
  { v: 'orcamento', l: 'Orçamento', cor: 'var(--st-orcamento)' },
  { v: 'agendado', l: 'Agendado', cor: 'var(--st-agendado)' },
  { v: 'aprovado', l: 'Executado', cor: 'var(--st-executado)' },
  { v: 'recusado', l: 'Recusado', cor: 'var(--st-cancelado)' },
  { v: 'terceirizado', l: 'Terceirizado', cor: 'var(--st-terceirizado)' },
]

export function ehSituacao(v: string | undefined | null): v is SituacaoChamado {
  return SITUACOES_CHAMADO.some((s) => s.v === v)
}

export function situacaoDe(c: { status: StatusChamado; motivo_id?: string | null }): SituacaoChamado {
  switch (c.status) {
    case 'executado': return 'aprovado'
    case 'terceirizado': return 'terceirizado'
    case 'agendado': return 'agendado'
    case 'cancelado': return 'recusado'
    case 'no_local': return c.motivo_id ? 'recusado' : 'agendado'
    case 'orcamento': return c.motivo_id ? 'recusado' : 'orcamento'
    default: return c.motivo_id ? 'recusado' : 'chamado'
  }
}

/** Nome da recusa pelo ponto em que parou (quando o motivo antigo não está mais na lista). */
const RECUSA_POR_STATUS: Partial<Record<StatusChamado, string>> = {
  chamado: 'Chamado', orcamento: 'Orçamento', no_local: 'Foi até o local', cancelado: 'Cancelado',
}

/** "Foi até o local", "Erro"… — o motivo da recusa para mostrar ao lado do chamado. */
export function motivoRecusa(
  c: { status: StatusChamado; motivo_id?: string | null },
  motivos: { id: string; nome: string }[],
): string {
  const m = c.motivo_id ? motivos.find((x) => x.id === c.motivo_id) : null
  return m?.nome ?? RECUSA_POR_STATUS[c.status] ?? 'Recusado'
}
