import type { SupabaseClient } from '@supabase/supabase-js'
import type { StatusChamado } from '@/lib/types'
import { traduzErro } from './chamados'

/* =====================================================================
   Relatórios: lê os chamados do período (só as colunas que importam) e
   agrega aqui no servidor. Volume pequeno (~2 mil/mês), então não precisa
   de RPC. As zonas internas do Rio (região) não entram em relatório: a
   menor unidade é a praça.
   ===================================================================== */

export interface FiltroRelatorio {
  inicio: string
  fim: string
  praca_id?: string | null
  marca_id?: string | null
}

/** Um chamado, só com o que os relatórios usam. */
export interface ChamadoRel {
  praca_id: string
  marca_id: string
  status: StatusChamado
  canal: 'whatsapp' | 'ligacao'
  turno: 'comercial' | 'noite' | 'fim_de_semana' | null
  problema: string | null
  agendado_data: string | null
  motivo: string | null
  parceiro: string | null
  valor_terceirizado: number
  receita_terceirizado: number
  /** total da OS (0 se não tem) */
  faturado: number
}

export interface LinhaGrupo {
  chave: string
  nome: string
  contatos: number
  executados: number
  faturado: number
}

export type StatusPerda = 'chamado' | 'orcamento' | 'no_local' | 'cancelado'

export interface DadosRelatorio {
  funil: { contatos: number; agendados: number; no_local: number; executados: number }
  /** resumo de cada base (viatura): mesmo funil + faturado */
  porBase: { praca_id: string; contatos: number; agendados: number; no_local: number; executados: number; faturado: number }[]
  perdas: { status: StatusPerda; total: number; motivos: { nome: string; qtd: number }[] }[]
  turnos: LinhaGrupo[]
  canais: LinhaGrupo[]
  problemas: LinhaGrupo[]
  terceirizados: { parceiro: string; qtd: number; valor: number; receita: number }[]
  totais: { contatos: number; executados: number; faturado: number; os: number; cancelados: number; receita_terceirizado: number }
}

const TURNO: Record<string, string> = { comercial: 'Horário comercial', noite: 'Noite', fim_de_semana: 'Fim de semana' }
const CANAL: Record<string, string> = { whatsapp: 'WhatsApp', ligacao: 'Ligação' }
const SEM_MOTIVO = 'Sem motivo informado'

const normaliza = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const capitaliza = (s: string) => { const t = s.trim().replace(/\s+/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() }

/** Agrega os chamados (função pura: também alimenta a prévia). */
export function agregaRelatorio(linhas: ChamadoRel[]): DadosRelatorio {
  const funil = { contatos: 0, agendados: 0, no_local: 0, executados: 0 }
  const bases = new Map<string, DadosRelatorio['porBase'][number]>()
  const perdas = new Map<StatusPerda, Map<string, number>>([['chamado', new Map()], ['orcamento', new Map()], ['no_local', new Map()], ['cancelado', new Map()]])
  const grupos = { turno: new Map<string, LinhaGrupo>(), canal: new Map<string, LinhaGrupo>(), problema: new Map<string, LinhaGrupo>() }
  const terc = new Map<string, { parceiro: string; qtd: number; valor: number; receita: number }>()
  const totais = { contatos: 0, executados: 0, faturado: 0, os: 0, cancelados: 0, receita_terceirizado: 0 }

  const soma = (mapa: Map<string, LinhaGrupo>, chave: string, nome: string, c: ChamadoRel) => {
    const g = mapa.get(chave) ?? { chave, nome, contatos: 0, executados: 0, faturado: 0 }
    g.contatos++
    if (c.status === 'executado') g.executados++
    g.faturado += c.faturado
    mapa.set(chave, g)
  }

  for (const c of linhas) {
    const exec = c.status === 'executado'
    funil.contatos++
    if (c.agendado_data || c.status === 'agendado' || c.status === 'no_local' || exec) funil.agendados++
    if (c.status === 'no_local' || exec) funil.no_local++
    if (exec) funil.executados++
    const b = bases.get(c.praca_id) ?? { praca_id: c.praca_id, contatos: 0, agendados: 0, no_local: 0, executados: 0, faturado: 0 }
    b.contatos++
    if (c.agendado_data || c.status === 'agendado' || c.status === 'no_local' || exec) b.agendados++
    if (c.status === 'no_local' || exec) b.no_local++
    if (exec) b.executados++
    b.faturado += c.faturado
    bases.set(c.praca_id, b)

    totais.contatos++
    if (exec) totais.executados++
    if (c.faturado > 0) { totais.faturado += c.faturado; totais.os++ }
    // recusado: cancelado, ou foi ao local e não fechou (chamado/orçamento contam no próprio grupo)
    const recusado = c.status === 'cancelado' || (!!c.motivo && c.status === 'no_local')
    if (recusado) totais.cancelados++

    // no local sem motivo = técnico ainda lá (não é perda)
    const p = c.status === 'no_local' && !c.motivo ? undefined : perdas.get(c.status as StatusPerda)
    if (p) { const m = c.motivo?.trim() || SEM_MOTIVO; p.set(m, (p.get(m) ?? 0) + 1) }

    soma(grupos.turno, c.turno ?? 'sem', c.turno ? TURNO[c.turno] ?? c.turno : 'Sem turno', c)
    soma(grupos.canal, c.canal, CANAL[c.canal] ?? c.canal, c)
    const prob = c.problema?.trim() ? normaliza(c.problema) : ''
    soma(grupos.problema, prob || 'sem', prob ? capitaliza(c.problema!) : 'Não informado', c)

    if (c.status === 'terceirizado') {
      const nome = c.parceiro?.trim() || 'Parceiro não informado'
      const k = normaliza(nome)
      const t = terc.get(k) ?? { parceiro: nome, qtd: 0, valor: 0, receita: 0 }
      t.qtd++
      t.valor += c.valor_terceirizado
      t.receita += c.receita_terceirizado
      terc.set(k, t)
      totais.receita_terceirizado += c.receita_terceirizado
    }
  }

  const porContatos = (a: LinhaGrupo, b: LinhaGrupo) => b.contatos - a.contatos || b.faturado - a.faturado
  const ordemTurno = ['comercial', 'noite', 'fim_de_semana', 'sem']
  return {
    funil,
    porBase: [...bases.values()].map((b) => ({ ...b, faturado: Math.round(b.faturado * 100) / 100 })).sort((a, b) => b.contatos - a.contatos),
    perdas: [...perdas].map(([status, m]) => ({
      status,
      total: [...m.values()].reduce((a, b) => a + b, 0),
      motivos: [...m].map(([nome, qtd]) => ({ nome, qtd })).sort((a, b) => b.qtd - a.qtd),
    })),
    turnos: [...grupos.turno.values()].sort((a, b) => ordemTurno.indexOf(a.chave) - ordemTurno.indexOf(b.chave)),
    canais: [...grupos.canal.values()].sort(porContatos),
    problemas: [...grupos.problema.values()].sort(porContatos),
    terceirizados: [...terc.values()].sort((a, b) => b.receita - a.receita || b.qtd - a.qtd),
    totais: { ...totais, faturado: Math.round(totais.faturado * 100) / 100 },
  }
}

type Linha = Omit<ChamadoRel, 'motivo' | 'faturado' | 'valor_terceirizado' | 'receita_terceirizado'> & {
  valor_terceirizado: number | string | null
  receita_terceirizado: number | string | null
  motivo: { nome: string } | { nome: string }[] | null
  os: { total: number | string | null } | { total: number | string | null }[] | null
}

const primeiro = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v)

/** Chamados do período (pela data do contato), com motivo e total da OS. */
export async function chamadosDoPeriodo(sb: SupabaseClient, f: FiltroRelatorio): Promise<ChamadoRel[]> {
  const out: ChamadoRel[] = []
  const PAGINA = 1000
  for (let pagina = 0; pagina < 50; pagina++) {
    let q = sb
      .from('chamados')
      .select('id,praca_id,marca_id,status,canal,turno,problema,agendado_data,parceiro,valor_terceirizado,receita_terceirizado,motivo:motivos(nome),os:ordens_servico(total)')
      .is('excluido_em', null)
      .eq('retorno', false)
      .gte('data_contato', f.inicio)
      .lte('data_contato', f.fim)
    if (f.praca_id) q = q.eq('praca_id', f.praca_id)
    if (f.marca_id) q = q.eq('marca_id', f.marca_id)
    const { data, error } = await q.order('id').range(pagina * PAGINA, pagina * PAGINA + PAGINA - 1)
    if (error) throw new Error(traduzErro(error.message))
    for (const r of (data ?? []) as unknown as Linha[]) {
      out.push({
        praca_id: r.praca_id, marca_id: r.marca_id, status: r.status, canal: r.canal, turno: r.turno,
        problema: r.problema, agendado_data: r.agendado_data, parceiro: r.parceiro,
        valor_terceirizado: Number(r.valor_terceirizado ?? 0),
        receita_terceirizado: Number(r.receita_terceirizado ?? 0),
        motivo: primeiro(r.motivo)?.nome ?? null,
        faturado: Number(primeiro(r.os)?.total ?? 0),
      })
    }
    if (!data || data.length < PAGINA) break
  }
  return out
}

export async function carregarRelatorio(sb: SupabaseClient, f: FiltroRelatorio): Promise<DadosRelatorio> {
  return agregaRelatorio(await chamadosDoPeriodo(sb, f))
}
