/* Formatos usados no Painel e nos Relatórios (telas de resultado). */
import type { AtalhoPainel } from '@/lib/db/painel'

export const PERIODOS: { v: AtalhoPainel; l: string }[] = [
  { v: 'hoje', l: 'Hoje' }, { v: 'ontem', l: 'Ontem' }, { v: 'semana', l: 'Semana' }, { v: 'mes', l: 'Mês' }, { v: 'mes_passado', l: 'Mês passado' },
]

const semCentavos = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const inteiro = new Intl.NumberFormat('pt-BR')

const limpa = (s: string) => s.replace(/ /g, ' ')

/** R$ 251.430 (sem centavos — para números grandes de resultado). */
export const reais = (v: number) => limpa(semCentavos.format(Math.round(v)))
/** R$ 251,4 mil (eixos e textos curtos). */
export const reaisCurto = (v: number) => (Math.abs(v) >= 1000 ? `R$ ${limpa(compacto.format(v))}` : reais(v))
/** 1.234 */
export const n = (v: number) => inteiro.format(v)
/** 30,8% */
export const pct = (v: number, casas = 1) => `${(Math.round(v * 10 ** casas) / 10 ** casas).toLocaleString('pt-BR')}%`
/** a ÷ b em % (0 se b = 0) */
export const taxa = (a: number, b: number) => (b > 0 ? (100 * a) / b : 0)

export const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const diaSemana = (d: string) => SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]

/** Variação percentual com sinal: "+12%" / "−8%" (null se não dá para comparar). */
export function variacao(atual: number, anterior: number): { texto: string; sobe: boolean } | null {
  if (!anterior) return null
  const v = Math.round((100 * (atual - anterior)) / anterior)
  return { texto: `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v)}%`, sobe: v >= 0 }
}
