// Utilidades de apresentação compartilhadas por Orçamentos e Ordens de serviço.
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { hojeSP, periodo, type Atalho } from '@/lib/domain/periodo'
import { normalizaTelefone, linkWhatsappCompartilhar } from '@/lib/domain/telefone'

export type Per = Extract<Atalho, 'hoje' | 'semana' | 'mes'> | 'tudo'
export const PERIODOS: { v: Per; l: string; no: string }[] = [
  { v: 'hoje', l: 'Hoje', no: 'hoje' },
  { v: 'semana', l: 'Semana', no: 'na semana' },
  { v: 'mes', l: 'Mês', no: 'no mês' },
  { v: 'tudo', l: 'Tudo', no: 'no total' },
]

export function lerPeriodo(v: string | undefined, padrao: Per = 'mes'): { per: Per; de?: string; ate?: string } {
  const per = (PERIODOS.some((p) => p.v === v) ? v : padrao) as Per
  if (per === 'tudo') return { per }
  const i = periodo(per)
  return { per, de: i.inicio, ate: i.fim }
}

/** "R$ 1.250" quando redondo, "R$ 1.250,50" quando tem centavos. */
export function dinheiroCurto(v: number | null | undefined): string {
  return formataDinheiro(v).replace(/,00$/, '')
}

/** "ORC-000123" → "ORC-123" (o zero à esquerda só atrapalha a leitura). */
export function numeroCurto(n: string | null | undefined): string {
  return (n ?? '').replace(/-0+(\d)/, '-$1')
}

/** Dia (yyyy-mm-dd) de um timestamp no fuso de São Paulo. */
export const diaSP = (iso: string) => hojeSP(new Date(iso))

const HM = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false })
/** "28/11 14:05" no fuso de São Paulo. */
export function dataHoraSP(iso: string): string {
  return `${ddmm(diaSP(iso))} ${HM.format(new Date(iso))}`
}

export const ddmm = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '')
export const ddmmaaaa = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '')

export function somaDias(d: string, n: number): string {
  const [y, m, dd] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10)
}

const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
/** Rótulo do grupo do dia: "Hoje", "Ontem", "Qui 26/11". */
export function rotuloDia(d: string, hoje: string): string {
  if (d === hoje) return 'Hoje'
  if (d === somaDias(hoje, -1)) return 'Ontem'
  const [y, m, dd] = d.split('-').map(Number)
  return `${SEMANA[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]} ${ddmm(d)}${d.slice(0, 4) !== hoje.slice(0, 4) ? `/${d.slice(2, 4)}` : ''}`
}

/** Agrupa uma lista já ordenada por dia. */
export function agruparPorDia<T>(itens: T[], dia: (t: T) => string): { dia: string; itens: T[] }[] {
  const grupos: { dia: string; itens: T[] }[] = []
  for (const i of itens) {
    const d = dia(i)
    const g = grupos[grupos.length - 1]
    if (g?.dia === d) g.itens.push(i)
    else grupos.push({ dia: d, itens: [i] })
  }
  return grupos
}

/**
 * Conversa com o cliente já com o texto. Usa api.whatsapp.com direto (o
 * redirecionamento do wa.me estraga acentos/símbolos). Sem telefone válido,
 * abre o compartilhar (escolhe a conversa).
 */
export function linkWhatsapp(telefone: string | null | undefined, texto: string): string {
  const d = normalizaTelefone(telefone)
  if (!d || d.length < 10) return linkWhatsappCompartilhar(texto)
  return `https://api.whatsapp.com/send?phone=55${d}&text=${encodeURIComponent(texto)}`
}

/** "Rua Barata Ribeiro, 100, ap 200 — Copacabana" */
export function enderecoCurto(e: { logradouro?: string | null; numero_endereco?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null }): string {
  const rua = [e.logradouro, e.numero_endereco, e.complemento].filter(Boolean).join(', ')
  const lugar = e.bairro || e.cidade
  return [rua, lugar].filter(Boolean).join(' — ')
}

/** Busca simples sem acento/maiúscula. */
export const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
