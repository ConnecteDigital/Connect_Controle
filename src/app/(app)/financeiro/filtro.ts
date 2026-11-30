import { periodo } from '@/lib/domain/periodo'
import { periodoPersonalizado, type AtalhoFin } from '@/lib/db/financeiro'
import type { FiltroTela } from './comum'

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/**
 * Filtro comum de Financeiro, Comissões e Notas a partir da URL:
 * ?praca=<id> (sem = rede toda) & p=mes|mes_passado|custom & de & ate.
 */
export function filtroDaUrl(sp: Record<string, string | string[] | undefined>, pracas: { id: string }[], hoje: string): FiltroTela {
  const pracaUrl = um(sp.praca)
  const praca_id = pracaUrl && pracas.some((p) => p.id === pracaUrl) ? pracaUrl : null
  const p = um(sp.p)
  const agora = new Date(`${hoje}T12:00:00-03:00`)
  if (p === 'custom') {
    const c = periodoPersonalizado(um(sp.de), um(sp.ate))
    if (c) return { praca_id, per: 'custom', ...c }
  }
  const per: AtalhoFin = p === 'mes_passado' ? 'mes_passado' : 'mes'
  const { inicio, fim } = periodo(per, agora)
  return { praca_id, per, inicio, fim }
}
