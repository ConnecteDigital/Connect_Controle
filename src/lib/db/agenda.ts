import type { SupabaseClient } from '@supabase/supabase-js'
import type { StatusChamado } from '@/lib/types'
import type { BlocoVisita, FaixaTecnico, MarcaTag } from '@/components/TecnicosHoje'

/**
 * Agenda vista por técnico (Início e Agenda). Só leitura.
 * Escopo: praça e marca opcionais (null = todas). Atendente sempre passa as
 * duas (linha atual); a segurança de verdade é a RLS por empresa.
 */
export interface FiltroAgenda {
  praca_id: string | null
  marca_id: string | null
}

/** Uma visita na agenda: só o que as telas de agenda mostram. */
export interface VisitaAgenda {
  id: string
  numero: string
  nome_contato: string | null
  problema: string | null
  logradouro: string | null
  numero_endereco: string | null
  bairro: string | null
  cidade: string | null
  status: StatusChamado
  agendado_data: string
  agendado_hora: string | null
  tecnico_id: string | null
  tecnico2_id?: string | null
  praca_id: string
  marca_id: string
}

/** Status que ocupam horário de técnico (cancelado aparece apagado, para ver o buraco). */
export const STATUS_VISITA: StatusChamado[] = ['agendado', 'no_local', 'executado', 'orcamento', 'cancelado']

const CAMPOS =
  'id,numero,nome_contato,problema,logradouro,numero_endereco,bairro,cidade,status,agendado_data,agendado_hora,tecnico_id,tecnico2_id,praca_id,marca_id'

/** Visitas com data de agendamento entre `de` e `ate` (yyyy-mm-dd), por data/hora. */
export async function visitasPeriodo(
  sb: SupabaseClient,
  f: FiltroAgenda,
  de: string,
  ate: string,
  status: StatusChamado[] = STATUS_VISITA,
): Promise<VisitaAgenda[]> {
  let q = sb
    .from('chamados')
    .select(CAMPOS)
    .is('excluido_em', null)
    .gte('agendado_data', de)
    .lte('agendado_data', ate)
    .in('status', status)
    .order('agendado_data')
    .order('agendado_hora', { nullsFirst: false })
    .limit(2000)
  if (f.praca_id) q = q.eq('praca_id', f.praca_id)
  if (f.marca_id) q = q.eq('marca_id', f.marca_id)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return (data ?? []) as VisitaAgenda[]
}

/* ------------------------------------------------------------------ datas (yyyy-mm-dd, sem fuso) */

export function somaDias(d: string, n: number): string {
  const [y, m, dd] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10)
}

/** 1 = segunda ... 7 = domingo */
export function diaDaSemana(d: string): number {
  const [y, m, dd] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, dd)).getUTCDay() || 7
}

/** Segunda-feira da semana de `d`. */
export function inicioDaSemana(d: string): string {
  return somaDias(d, 1 - diaDaSemana(d))
}

export const DIA_LONGO = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
export const DIA_CURTO = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** "Segunda, 30 de novembro" */
export function dataPorExtenso(d: string): string {
  const [, m, dd] = d.split('-').map(Number)
  return `${DIA_LONGO[diaDaSemana(d)]}, ${dd} de ${MESES[m - 1]}`
}

/** "30/11" */
export const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

export const dataValida = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

/* ------------------------------------------------------------------ montagem (pura) para a linha do tempo */

const PALAVRAS_EMPRESA = /^(condom[ií]nio|edif[ií]cio|restaurante|escola|col[eé]gio|hotel|pousada|cl[ií]nica|hospital|igreja|padaria|bar|loja|mercado|supermercado|academia|pr[eé]dio|empresa|lanchonete|farm[aá]cia|creche|shopping|posto)$/i

/** "Mariana Costa" → "Mariana C."; nome de empresa fica inteiro (o CSS corta). */
export function nomeCurto(nome: string | null | undefined): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return 'Sem nome'
  if (partes.length === 1 || PALAVRAS_EMPRESA.test(partes[0])) return partes.join(' ')
  return `${partes[0]} ${partes[partes.length - 1][0].toUpperCase()}.`
}

export const horaCurta = (h: string | null | undefined) => (h ? h.slice(0, 5) : null)

/** Visita → bloco da linha do tempo. `marca` só quando a tela mistura marcas. */
export function paraBloco(v: VisitaAgenda, marca?: MarcaTag | null): BlocoVisita {
  return {
    id: v.id,
    hora: horaCurta(v.agendado_hora),
    cliente: nomeCurto(v.nome_contato),
    status: v.status,
    tecnico_id: v.tecnico_id,
    bairro: v.bairro || v.cidade,
    problema: v.problema,
    marca: marca ?? null,
  }
}

/**
 * Etiqueta de marca de cada visita: só quando a tela mistura marcas, e só
 * para a marca que não é a do contexto (a do contexto é o "normal").
 */
export function marcaDaVisita(
  marcas: { id: string; nome_curto: string; cor: string | null }[],
  marcaContexto: string | null | undefined,
  mistura: boolean,
): (marcaId: string) => MarcaTag | null {
  const mapa = new Map(marcas.map((m) => [m.id, { nome: m.nome_curto, cor: m.cor }]))
  return (id) => (mistura && id !== marcaContexto ? mapa.get(id) ?? null : null)
}

export interface TecnicoSimples { id: string; nome: string; praca_id: string | null }

/**
 * Faixas da linha do tempo. Numa praça: todos os técnicos ativos dela (mesmo
 * sem visita) + quem de fora tiver visita lá. Na rede: só quem tem visita,
 * com a praça embaixo do nome.
 */
export function faixasTecnicos(
  tecnicos: TecnicoSimples[],
  visitas: Pick<VisitaAgenda, 'tecnico_id'>[],
  praca_id: string | null,
  nomePraca?: (id: string | null) => string | null,
): FaixaTecnico[] {
  const comVisita = new Set(visitas.map((v) => v.tecnico_id).filter(Boolean) as string[])
  return tecnicos
    .filter((t) => (praca_id ? t.praca_id === praca_id || comVisita.has(t.id) : comVisita.has(t.id)))
    .map((t) => ({ id: t.id, nome: t.nome, sub: praca_id && t.praca_id === praca_id ? null : nomePraca?.(t.praca_id) ?? null }))
}
