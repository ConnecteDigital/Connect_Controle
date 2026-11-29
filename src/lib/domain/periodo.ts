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

export type Atalho = 'hoje' | 'ontem' | 'semana' | 'mes' | 'mes_passado'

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
  }
}
