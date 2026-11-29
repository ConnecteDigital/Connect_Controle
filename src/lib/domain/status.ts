import type { StatusChamado } from '@/lib/types'

/**
 * Funil do chamado:
 *   chamado → agendado → no_local → executado
 *   chamado / no_local → orcamento (passou preço, não fechou)
 *   qualquer etapa aberta → cancelado (motivo) | terceirizado (parceiro)
 */
export const STATUS: Array<{
  valor: StatusChamado
  label: string
  descricao: string
  /** chave de cor para o visual (definido no tema) */
  tom: 'neutro' | 'info' | 'alerta' | 'progresso' | 'sucesso' | 'roxo' | 'perigo'
  final: boolean
}> = [
  { valor: 'chamado', label: 'Chamado', descricao: 'Contato chegou', tom: 'neutro', final: false },
  { valor: 'orcamento', label: 'Orçamento', descricao: 'Passou preço e não fechou', tom: 'alerta', final: false },
  { valor: 'agendado', label: 'Agendado', descricao: 'Data e técnico definidos', tom: 'info', final: false },
  { valor: 'no_local', label: 'No local', descricao: 'Técnico foi até o local', tom: 'progresso', final: false },
  { valor: 'executado', label: 'Executado', descricao: 'Serviço feito, tem OS', tom: 'sucesso', final: true },
  { valor: 'terceirizado', label: 'Terceirizado', descricao: 'Passado para parceiro', tom: 'roxo', final: true },
  { valor: 'cancelado', label: 'Cancelado', descricao: 'Não vai acontecer', tom: 'perigo', final: true },
]

export const STATUS_LABEL = Object.fromEntries(STATUS.map((s) => [s.valor, s.label])) as Record<StatusChamado, string>

/** Próximos passos sugeridos em cada etapa (botões rápidos da tela). */
export const PROXIMOS: Record<StatusChamado, StatusChamado[]> = {
  chamado: ['agendado', 'orcamento', 'terceirizado', 'cancelado'],
  orcamento: ['agendado', 'cancelado'],
  agendado: ['no_local', 'executado', 'orcamento', 'cancelado'],
  no_local: ['executado', 'orcamento', 'cancelado'],
  executado: [],
  terceirizado: ['chamado'],
  cancelado: ['chamado'],
}

/** Status em que pedir motivo faz sentido (lista vem da tabela motivos). */
export const STATUS_COM_MOTIVO: StatusChamado[] = ['chamado', 'orcamento', 'no_local', 'cancelado', 'terceirizado']

export interface DadosMudanca {
  agendado_data?: string | null
  motivo_id?: string | null
  motivo_obs?: string | null
  parceiro?: string | null
}

/**
 * Valida a mudança de status antes de mandar para o banco.
 * Devolve a mensagem de erro (para a tela) ou null.
 */
export function validaMudanca(de: StatusChamado, para: StatusChamado, dados: DadosMudanca): string | null {
  if (de === para) return null
  if (de === 'executado') return 'Chamado executado já tem OS. Para mudar, ajuste ou exclua a OS.'
  if (para === 'executado') return 'Para marcar como executado, preencha a ordem de serviço.'
  if (para === 'agendado' && !dados.agendado_data) return 'Informe a data do agendamento.'
  if (para === 'cancelado' && !dados.motivo_id && !dados.motivo_obs?.trim()) return 'Informe o motivo do cancelamento.'
  return null
}
