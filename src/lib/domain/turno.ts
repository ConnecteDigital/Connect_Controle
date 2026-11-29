import type { HorarioComercial, Turno } from '@/lib/types'

export const HORARIO_PADRAO: HorarioComercial = { dias: [1, 2, 3, 4, 5], inicio: '08:00', fim: '18:00' }

export const TURNO_LABEL: Record<Turno, string> = {
  comercial: 'Comercial',
  noite: 'Noite',
  fim_de_semana: 'Fim de semana',
}

function minutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}

/** Dia ISO (1 = segunda ... 7 = domingo) de uma data yyyy-mm-dd, sem fuso. */
export function diaIso(data: string): number {
  const [y, m, d] = data.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 = domingo
  return dow === 0 ? 7 : dow
}

/**
 * Mesmo cálculo de public.turno_de no banco — usado para mostrar o turno
 * na tela antes de salvar. Quem manda é o banco.
 */
export function turnoDe(data: string, hora: string, horario: HorarioComercial = HORARIO_PADRAO): Turno {
  if (!horario.dias.includes(diaIso(data))) return 'fim_de_semana'
  const t = minutos(hora)
  if (t < minutos(horario.inicio) || t >= minutos(horario.fim)) return 'noite'
  return 'comercial'
}
