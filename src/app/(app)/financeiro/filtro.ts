import { lerPeriodo, type ChavePeriodo } from '@/lib/domain/periodo'
import type { FiltroTela } from './comum'

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/**
 * Filtro comum de Financeiro, Comissões e Notas a partir da URL:
 * ?praca=<id> (sem = rede toda) & p=<atalho|custom> & de & ate (sem "tudo").
 */
export function filtroDaUrl(sp: Record<string, string | string[] | undefined>, pracas: { id: string }[], hoje: string): FiltroTela {
  const pracaUrl = um(sp.praca)
  const praca_id = pracaUrl && pracas.some((p) => p.id === pracaUrl) ? pracaUrl : null
  const agora = new Date(`${hoje}T12:00:00-03:00`)
  const { chave, periodo } = lerPeriodo(sp, 'mes', {
    permitidos: ['hoje', 'ontem', 'semana', 'mes', 'mes_passado', 'ano', 'ano_passado'], maxDias: 400, agora,
  })
  return { praca_id, per: chave as Exclude<ChavePeriodo, 'tudo'>, inicio: periodo!.inicio, fim: periodo!.fim }
}
