/** Datas "do dia" sempre no fuso de São Paulo, em yyyy-mm-dd. */
const FUSO = 'America/Sao_Paulo'

export function hojeSP(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(agora)
}

export function horaSP(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hour12: false }).format(agora)
}

function soma(data: string, dias: number): string {
  const [y, m, d] = data.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + dias))
  return t.toISOString().slice(0, 10)
}

export type Atalho = 'hoje' | 'ontem' | 'semana' | 'mes' | 'mes_passado' | 'ano' | 'ano_passado'
/** O que pode estar escolhido num filtro de período: atalho, tudo ou intervalo livre. */
export type ChavePeriodo = Atalho | 'tudo' | 'custom'

export const ROTULO_PERIODO: Record<Atalho | 'tudo', string> = {
  hoje: 'Hoje', ontem: 'Ontem', semana: 'Esta semana', mes: 'Este mês', mes_passado: 'Mês passado',
  ano: 'Este ano', ano_passado: 'Ano passado', tudo: 'Tudo',
}
const ATALHOS = Object.keys(ROTULO_PERIODO).filter((k) => k !== 'tudo') as Atalho[]

export interface Periodo {
  inicio: string
  fim: string
  label: string
}

export function periodo(atalho: Atalho, agora: Date = new Date()): Periodo {
  const hoje = hojeSP(agora)
  const [y, m] = hoje.split('-').map(Number)
  switch (atalho) {
    case 'hoje':
      return { inicio: hoje, fim: hoje, label: 'Hoje' }
    case 'ontem': {
      const o = soma(hoje, -1)
      return { inicio: o, fim: o, label: 'Ontem' }
    }
    case 'semana': {
      // segunda a domingo
      const [yy, mm, dd] = hoje.split('-').map(Number)
      const dow = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay() || 7
      const ini = soma(hoje, 1 - dow)
      return { inicio: ini, fim: soma(ini, 6), label: 'Esta semana' }
    }
    case 'mes': {
      const ini = `${y}-${String(m).padStart(2, '0')}-01`
      const fim = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
      return { inicio: ini, fim, label: 'Este mês' }
    }
    case 'mes_passado': {
      const py = m === 1 ? y - 1 : y
      const pm = m === 1 ? 12 : m - 1
      const ini = `${py}-${String(pm).padStart(2, '0')}-01`
      const fim = new Date(Date.UTC(py, pm, 0)).toISOString().slice(0, 10)
      return { inicio: ini, fim, label: 'Mês passado' }
    }
    case 'ano':
      return { inicio: `${y}-01-01`, fim: `${y}-12-31`, label: 'Este ano' }
    case 'ano_passado':
      return { inicio: `${y - 1}-01-01`, fim: `${y - 1}-12-31`, label: 'Ano passado' }
  }
}

/** yyyy-mm-dd de verdade (dia existe no calendário). */
export function dataIsoValida(v: string | null | undefined): v is string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const [y, m, d] = v.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}

/** "01/11 – 15/11" (com o ano quando não é o ano atual); um dia só: "05/11/2026". */
export function rotuloIntervalo(de: string, ate: string, agora: Date = new Date()): string {
  const ano = hojeSP(agora).slice(0, 4)
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
  if (de === ate) return `${dm(de)}/${de.slice(0, 4)}`
  const comAno = de.slice(0, 4) !== ano || ate.slice(0, 4) !== ano
  return comAno ? `${dm(de)}/${de.slice(2, 4)} – ${dm(ate)}/${ate.slice(2, 4)}` : `${dm(de)} – ${dm(ate)}`
}

/** Intervalo livre (inverte se vier de trás para frente). */
export function intervalo(de: string, ate: string, agora: Date = new Date()): Periodo {
  const [inicio, fim] = de <= ate ? [de, ate] : [ate, de]
  return { inicio, fim, label: rotuloIntervalo(inicio, fim, agora) }
}

export interface PeriodoEscolhido {
  /** atalho, 'tudo' ou 'custom' (intervalo livre de/ate) */
  chave: ChavePeriodo
  /** null = sem limite de datas ('tudo') */
  periodo: Periodo | null
}

/**
 * Lê o período da URL: ?p=<atalho|tudo|custom>&de=yyyy-mm-dd&ate=yyyy-mm-dd.
 * Aceita ?p=personalizado (nome antigo de custom). Atalho desconhecido ou
 * fora de `permitidos` cai no padrão; custom com datas inválidas também.
 * `maxDias` limita o intervalo livre (conta a partir do fim).
 */
export function lerPeriodo(
  sp: Record<string, string | string[] | undefined>,
  padrao: Atalho | 'tudo',
  opcoes: { permitidos?: (Atalho | 'tudo')[]; maxDias?: number; agora?: Date } = {},
): PeriodoEscolhido {
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
  const p = um(sp.p)
  const de = um(sp.de)
  const ate = um(sp.ate)
  const agora = opcoes.agora ?? new Date()
  if ((p === 'custom' || p === 'personalizado') && dataIsoValida(de) && dataIsoValida(ate)) {
    const { fim, inicio: ini } = intervalo(de, ate, agora)
    const inicio = opcoes.maxDias && soma(ini, opcoes.maxDias) < fim ? soma(fim, -opcoes.maxDias) : ini
    return { chave: 'custom', periodo: intervalo(inicio, fim, agora) }
  }
  const ok = (v: string | undefined): v is Atalho | 'tudo' =>
    !!v && (v === 'tudo' || (ATALHOS as string[]).includes(v)) && (!opcoes.permitidos || (opcoes.permitidos as string[]).includes(v))
  const chave = ok(p) ? p : padrao
  return { chave, periodo: chave === 'tudo' ? null : periodo(chave, agora) }
}
