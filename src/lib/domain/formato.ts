import { dataBR } from './romaneio'

export { dataBR }

/** "2026-11-28" + "14:05:00" → "28/11 14:05" */
export function dataHoraCurta(data: string | null, hora?: string | null): string {
  if (!data) return ''
  const [, m, d] = data.split('-')
  return `${d}/${m}${hora ? ' ' + hora.slice(0, 5) : ''}`
}

/** "há 12 min", "há 3 h", "ontem", "há 5 dias" */
export function haQuanto(iso: string, agora: Date = new Date()): string {
  const seg = Math.max(0, (agora.getTime() - new Date(iso).getTime()) / 1000)
  if (seg < 60) return 'agora'
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`
  if (seg < 86400) return `há ${Math.floor(seg / 3600)} h`
  const dias = Math.floor(seg / 86400)
  return dias === 1 ? 'ontem' : `há ${dias} dias`
}
