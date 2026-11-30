import type { StatusPerda } from '@/lib/db/relatorios'

export const STATUS_PERDA: Record<StatusPerda, { titulo: string; curto: string; dica: string }> = {
  cancelado: { titulo: 'Cancelados', curto: 'Cancelados', dica: 'inclui os marcados como ERRO' },
  orcamento: { titulo: 'Ficou no orçamento', curto: 'Orçamento', dica: 'passou preço e não fechou' },
  chamado: { titulo: 'Ficou só no chamado', curto: 'Só chamado', dica: 'contato que não andou' },
}

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/
/** Aceita só yyyy-mm-dd válido. */
export const dataValida = (s: string | null | undefined): s is string =>
  !!s && RE_DATA.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s
