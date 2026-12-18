'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'motion/react'
import { Printer, RefreshCw, Truck, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Card, Kpi, Ponto, Vazio, chipFiltro } from '@/components/ui'
import { agrupaPorPraca, totalGeral, type PontoFaturado } from '@/lib/db/painel'
import { FiltroPeriodo } from '@/components/FiltroPeriodo'
import type { ChavePeriodo } from '@/lib/domain/periodo'
import { STATUS_LABEL } from '@/lib/domain/status'
import type { LinhaRanking, ResumoPraca, StatusChamado } from '@/lib/types'
import { GraficoFaturado } from './GraficoFaturado'
import { ddmm, n, pct, reais, variacao } from './formato'

/* =====================================================================
   Painel da rede (tela de resultado). Só apresentação: recebe tudo pronto
   do servidor (ou dos dados fictícios da prévia). Filtros vivem na URL:
   ?p=<período>&m=<marca>&praca=<praça>.
   ===================================================================== */

export type AbaRanking = 'atendente' | 'tecnico' | 'praca' | 'servico'
const ABAS: { v: AbaRanking; l: string }[] = [
  { v: 'atendente', l: 'Atendentes' }, { v: 'tecnico', l: 'Técnicos' }, { v: 'praca', l: 'Praças' }, { v: 'servico', l: 'Serviços' },
]

export interface PracaPainel { id: string; nome: string; uf: string | null }
export interface MarcaPainel { id: string; nome: string; cor: string | null }
export interface TotaisComparacao { chamados: number; executados: number; faturado: number }

export interface PropsPainel {
  /** rota base dos links ("/painel" ou a prévia) */
  base: string
  /** gestor/financeiro/visualizador: rede toda; atendente: só a linha dela */
  rede: boolean
  per: ChavePeriodo
  /** período atual (yyyy-mm-dd) — calendário e links do intervalo livre */
  inicio: string
  fim: string
  marcaSel: string | null
  pracaSel: string | null
  periodoLabel: string
  /** "01/11 – 30/11" */
  datas: string
  /** atendente: "Rio de Janeiro · SOS" */
  linhaNome?: string
  marcas: MarcaPainel[]
  pracas: PracaPainel[]
  /** praça × marca do período (já filtrado pela marca, não pela praça) */
  linhas: ResumoPraca[]
  anterior: TotaisComparacao | null
  comparaLabel: string
  serie: PontoFaturado[]
  serieLabel: string
  rankings: Partial<Record<AbaRanking, LinhaRanking[]>>
  /** período Hoje: as mesmas linhas de ontem (bloco "Hoje × ontem" e ontem em cada base) */
  ontem?: ResumoPraca[] | null
  /** visitas já agendadas para amanhã (bloco "Amanhã") */
  amanha?: { data: string; visitas: { praca_id: string; marca_id: string; agendado_hora: string | null; tecnico_id: string | null }[] } | null
  /** visitas marcadas para hoje (qualquer situação: ainda aguardando, no local, feitas...) */
  agendaHoje?: { data: string; visitas: VisitaHoje[] } | null
}

type Grupo = ReturnType<typeof agrupaPorPraca>[number]

/** Chegou na agenda (agendado, no local ou executado). */
const naAgenda = (r: Pick<ResumoPraca, 'agendados' | 'no_local' | 'executados'>) => r.agendados + r.no_local + r.executados

const DISTRIBUICAO: [keyof ResumoPraca, StatusChamado][] = [
  ['em_chamado', 'chamado'], ['orcamentos', 'orcamento'], ['agendados', 'agendado'], ['no_local', 'no_local'],
  ['executados', 'executado'], ['terceirizados', 'terceirizado'], ['cancelados', 'cancelado'],
]

const suave = { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] } as const
/** na distribuição, "cancelado" soma todas as recusas */
const rotuloSeg = (st: StatusChamado) => (st === 'cancelado' ? 'Recusado' : st === 'executado' ? 'Executado' : STATUS_LABEL[st])

export function Painel(props: PropsPainel) {
  const { base, rede, per, marcaSel, pracaSel, marcas, pracas, linhas, anterior, comparaLabel } = props

  const href = (mud: { p?: string | null; m?: string | null; praca?: string | null }) => {
    const q = new URLSearchParams()
    const p = mud.p !== undefined ? mud.p : per
    const m = mud.m !== undefined ? mud.m : marcaSel
    const pr = mud.praca !== undefined ? mud.praca : pracaSel
    if (p && p !== 'hoje') q.set('p', p)
    if (p === 'custom') { q.set('de', props.inicio); q.set('ate', props.fim) }
    if (m) q.set('m', m)
    if (pr) q.set('praca', pr)
    const s = q.toString()
    return s ? `${base}?${s}` : base
  }

  const grupos = agrupaPorPraca(linhas)
  const sel = pracaSel ? grupos.find((g) => g.praca_id === pracaSel) ?? null : null
  const escopo = sel ? sel.marcas : linhas
  const t = totalGeral(escopo)
  // ontem (período Hoje): total da seleção e de cada praça
  const linhasOntemSel = (props.ontem ?? []).filter((l) => (!pracaSel || l.praca_id === pracaSel) && (!marcaSel || l.marca_id === marcaSel))
  const totalOntem = totalGeral(linhasOntemSel)
  const agendaOntem = linhasOntemSel.reduce((a, l) => a + naAgenda(l), 0)
  const ontemDe = (pracaId: string) => {
    if (!props.ontem) return null
    const ls = props.ontem.filter((l) => l.praca_id === pracaId && (!marcaSel || l.marca_id === marcaSel))
    return { chamados: ls.reduce((a, l) => a + l.chamados, 0), executados: ls.reduce((a, l) => a + l.os_qtd, 0), faturado: ls.reduce((a, l) => a + l.faturado, 0) }
  }
  const soma = (k: keyof ResumoPraca) => escopo.reduce((a, l) => a + Number(l[k]), 0)
  const agenda = soma('agendados') + soma('no_local') + soma('executados')
  const terceirizado = soma('receita_terceirizado')
  const qtdTerc = soma('terceirizados')
  const ufDe = new Map(pracas.map((p) => [p.id, p.uf]))
  const corDe = new Map(marcas.map((m) => [m.id, m.cor]))
  const marcaAtual = marcas.find((m) => m.id === marcaSel) ?? null

  const vContatos = anterior ? variacao(t.chamados, anterior.chamados) : null
  const vExec = anterior ? variacao(t.os_qtd, anterior.executados) : null
  // faturado do período: de chamados do período × de chamados de dias anteriores
  const quebra = divisaoFaturado(t, per)
  const vFat = anterior ? variacao(t.faturado, anterior.faturado) : null
  const comDelta = (v: ReturnType<typeof variacao>, resto?: string) =>
    v ? `${v.texto} ${comparaLabel}` : resto

  const onde = sel ? sel.praca : rede ? 'na rede' : props.linhaNome ?? ''
  const titulo = rede ? (sel ? sel.praca : 'Painel da rede') : 'Painel'
  const frase = `${reais(t.faturado)} ${per === 'hoje' ? 'hoje' : per === 'ontem' ? 'ontem' : props.periodoLabel.toLowerCase()}${sel || !rede ? '' : ' na rede'}.`

  return (
    <div className="flex flex-col gap-3.5 pb-4">
      {/* ------------------------------------------------------------ cabeçalho */}
      <header className="pt-2">
        <h1 className="font-display text-[30px] font-bold leading-[1.04] tracking-[-0.04em] sm:text-[40px]">
          {titulo}.<br />
          <span className="text-faint">{frase}</span>
        </h1>
        <p className="mt-2 text-[13.5px] text-soft">
          {props.periodoLabel} <span className="num">· {props.datas}</span>
          {rede && !sel && <> · {grupos.length} praças</>}
          {!rede && props.linhaNome && <> · {props.linhaNome}</>}
          {marcaAtual && <> · só {marcaAtual.nome}</>}
        </p>
        <AtualizaSozinho />
      </header>

      {/* ------------------------------------------------------------ filtros */}
      <div className="flex flex-wrap items-center gap-2">
        <FiltroPeriodo chave={per} de={props.inicio} ate={props.fim} limpar={[]} />
        {/* relatório de OS do mesmo período/base/marca, para imprimir ou salvar em PDF */}
        <Link href={'/painel/imprimir' + href({}).slice(base.length)} className={chipFiltro(false)} title="Relatório de OS para imprimir ou salvar em PDF">
          <Printer size={13} strokeWidth={2.25} />Imprimir / PDF
        </Link>
        {rede && (
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <Link href={href({ m: null })} scroll={false} className={chipFiltro(!marcaSel)}>Todas</Link>
            {marcas.map((m) => (
              <Link key={m.id} href={href({ m: m.id })} scroll={false} className={chipFiltro(marcaSel === m.id)}>
                <Ponto cor={m.cor} />{m.nome}
              </Link>
            ))}
            {sel && (
              <Link href={href({ praca: null })} scroll={false} aria-label={`Tirar o filtro ${sel.praca}`}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-surface pl-3.5 pr-2.5 text-[12.5px] font-semibold text-fg shadow-[0_0_0_1.5px_var(--foreground)]">
                {sel.praca}<X size={13} strokeWidth={2.5} />
              </Link>
            )}
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------ KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi className="col-span-2 order-first md:order-last xl:order-last" destaque label={`Faturado ${per === 'hoje' ? 'hoje' : ''}`.trim()}
          valor={reais(t.faturado)} detalhe={quebra ?? comDelta(vFat, t.a_receber > 0 ? `${reais(t.a_receber)} a receber` : 'tudo recebido')} />
        <Kpi label="Contatos" valor={n(t.chamados)} detalhe={comDelta(vContatos, `${n(t.cancelados)} recusados`)} tomDetalhe={vContatos?.sobe ? 'positivo' : 'neutro'} />
        <Kpi label="Agendados" valor={n(agenda)} detalhe={`${n(soma('agendados'))} aguardando visita`} />
        <Kpi label="Executados" valor={n(t.os_qtd)} detalhe={t.os_anteriores ? `${n(t.os_qtd - t.os_anteriores)} do ${per === 'hoje' ? 'dia' : 'período'} · ${n(t.os_anteriores)} de antes` : comDelta(vExec, 'serviços feitos')} tomDetalhe={vExec?.sobe ? 'positivo' : 'neutro'} />
        <Kpi label="Conversão" valor={pct(t.taxa_conversao)} detalhe="viraram serviço" />
        <Kpi label="Ticket médio" valor={reais(t.ticket_medio)} detalhe={`${n(t.os_qtd)} OS no período`} />
        <Kpi label="Terceirizado" valor={reais(terceirizado)} detalhe={qtdTerc ? `${n(qtdTerc)} serviço${qtdTerc > 1 ? 's' : ''} · 50%` : 'nenhum no período'} />
      </div>

      {props.ontem && <HojeOntem hoje={{ ...t, executados: t.os_qtd }} hojeAgenda={agenda} ontem={{ ...totalOntem, executados: totalOntem.os_qtd }} ontemAgenda={agendaOntem} />}

      {/* ------------------------------------------------------------ praças */}
      {rede ? (
        <section className="mt-2">
          <TituloSecao acao={sel ? <Link href={href({ praca: null })} scroll={false} className="hover:text-fg">ver rede toda</Link> : 'toque numa praça para ver o detalhe'}>
            Bases (viaturas)
          </TituloSecao>
          {grupos.length ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 xl:grid-cols-4">
              {grupos.map((g, i) => (
                <CartaoPraca key={g.praca_id} g={g} uf={ufDe.get(g.praca_id) ?? null} cores={corDe} i={i} per={per} ontem={ontemDe(g.praca_id)}
                  largo={i === 0 && grupos.length % 2 === 1} ativo={g.praca_id === pracaSel} apagado={!!pracaSel && g.praca_id !== pracaSel}
                  href={href({ praca: g.praca_id === pracaSel ? null : g.praca_id })} />
              ))}
            </div>
          ) : (
            <Card><Vazio titulo="Nenhuma praça ativa">Cadastre praças e sites para ver o painel.</Vazio></Card>
          )}
          <AnimatePresence initial={false} mode="wait">
            {sel && <DetalhePraca key={sel.praca_id} g={sel} cores={corDe} fechar={href({ praca: null })} />}
          </AnimatePresence>
        </section>
      ) : (
        <section className="mt-2">
          <TituloSecao>Sua linha</TituloSecao>
          {grupos[0] ? <DetalhePraca g={grupos[0]} cores={corDe} /> : <Card><Vazio titulo="Sem dados desta linha" /></Card>}
        </section>
      )}

      {props.agendaHoje && (
        <HojeAgenda data={props.agendaHoje.data} visitas={props.agendaHoje.visitas} pracaSel={pracaSel}
          bases={rede ? props.pracas.map((p) => ({ id: p.id, nome: p.nome })) : grupos.map((g) => ({ id: g.praca_id, nome: g.praca }))} />
      )}

      {props.amanha && (
        <Amanha data={props.amanha.data} visitas={props.amanha.visitas} pracaSel={pracaSel}
          bases={rede ? props.pracas.map((p) => ({ id: p.id, nome: p.nome })) : grupos.map((g) => ({ id: g.praca_id, nome: g.praca }))} />
      )}

      {/* ------------------------------------------------------------ gráfico + rankings */}
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-3.5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <section className="flex min-w-0 flex-col rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
          <header className="mb-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">Faturado por dia</h2>
              <p className="mt-0.5 text-[12.5px] text-faint">{props.serieLabel} · pela data de execução da OS · {onde}</p>
            </div>
            <MelhorDia serie={props.serie} />
          </header>
          {props.serie.some((p) => p.total > 0)
            ? <GraficoFaturado dados={props.serie} className="min-h-[240px] flex-1" />
            : <p className="grid min-h-[240px] flex-1 place-items-center text-[13px] text-soft">Nenhuma OS no período.</p>}
        </section>
        <Rankings rankings={props.rankings} rede={rede} />
      </div>
    </div>
  )
}

/* ====================================================================== */

function TituloSecao({ children, acao }: { children: ReactNode; acao?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
      <h2 className="font-display text-[18px] font-semibold tracking-[-0.02em]">{children}</h2>
      {acao && <span className="truncate text-[12.5px] text-faint">{acao}</span>}
    </div>
  )
}

function MelhorDia({ serie }: { serie: PontoFaturado[] }) {
  const melhor = serie.reduce<PontoFaturado | null>((a, p) => (p.total > (a?.total ?? 0) ? p : a), null)
  if (!melhor) return null
  return (
    <div className="shrink-0 text-right leading-tight">
      <p className="text-[12px] text-faint">melhor dia <span className="num">{ddmm(melhor.dia)}</span></p>
      <p className="num font-display text-[15px] font-semibold">{reais(melhor.total)}</p>
    </div>
  )
}

/** Barrinha de funil: contatos → na agenda → executados. */
function MiniFunil({ contatos, agenda, executados, className = '' }: { contatos: number; agenda: number; executados: number; className?: string }) {
  const w = (v: number) => `${contatos ? Math.min(100, Math.max(2, (100 * v) / contatos)) : 0}%`
  const linha = (v: number, cor: string, label: string) => (
    <div className="flex h-[7px] w-full justify-center" title={`${label}: ${v}`}>
      <motion.span className="h-full rounded-full" style={{ background: cor }} initial={{ width: 0 }} animate={{ width: w(v) }} transition={suave} />
    </div>
  )
  return (
    <div className={`flex flex-col gap-[3px] ${className}`} role="img" aria-label={`${contatos} contatos, ${agenda} agendados, ${executados} executados`}>
      {linha(contatos, 'color-mix(in srgb, var(--foreground) 16%, transparent)', 'Contatos')}
      {linha(agenda, 'var(--st-agendado)', 'Agendados')}
      {linha(executados, 'var(--st-executado)', 'Executados')}
    </div>
  )
}

function CartaoPraca({ g, uf, cores, href, ativo, apagado, largo, i, ontem, per }: {
  per: string
  g: Grupo; uf: string | null; cores: Map<string, string | null>; href: string; ativo: boolean; apagado: boolean; largo: boolean; i: number
  ontem?: { chamados: number; executados: number; faturado: number } | null
}) {
  const funil = (
    <>
      <MiniFunil className="mt-4" contatos={g.chamados} agenda={naAgenda(g)} executados={g.os_qtd} />
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          { l: 'Contatos', v: g.chamados, cor: 'color-mix(in srgb, var(--foreground) 40%, transparent)' },
          { l: 'Agendados', v: naAgenda(g), cor: 'var(--st-agendado)' },
          { l: 'Executados', v: g.os_qtd, cor: 'var(--st-executado)' },
        ].map((x) => (
          <div key={x.l} className="min-w-0 rounded-xl bg-surface-2 px-1.5 py-2">
            <p className="num font-display text-[20px] font-bold leading-none tracking-[-0.03em]">{n(x.v)}</p>
            <p className="mt-1 flex items-center justify-center gap-1 truncate text-[11px] text-soft"><Ponto cor={x.cor} />{x.l}</p>
          </div>
        ))}
      </div>
      {ontem && (
        <p className="num mt-2 text-[11.5px] text-faint">
          ontem: {n(ontem.chamados)} contatos · {n(ontem.executados)} executados · {reais(ontem.faturado)}
        </p>
      )}
    </>
  )
  return (
    <motion.div className={`min-w-0 ${largo ? 'md:col-span-2' : ''}`}
      initial={{ opacity: 0, y: 10 }} animate={{ opacity: apagado ? 0.5 : 1, y: 0 }} transition={{ ...suave, delay: Math.min(i, 8) * 0.03 }}>
      <Link href={href} scroll={false} aria-current={ativo ? 'true' : undefined}
        className={`flex h-full flex-col rounded-[26px] bg-surface p-5 shadow-sombra transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 ${
          ativo ? 'shadow-[0_0_0_2px_var(--foreground)]' : 'hover:shadow-[0_0_0_1px_var(--border-strong),0_14px_34px_-20px_rgba(20,18,16,.35)]'}`}>
        <div className="flex items-start justify-between gap-3">
          <p className="flex min-w-0 items-center gap-2 font-display text-[15px] font-semibold tracking-[-0.01em]">
            <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-[color-mix(in_srgb,var(--primary)_14%,transparent)] text-primary-ink" aria-hidden><Truck size={17} strokeWidth={2.2} /></span>
            <span className="truncate">{g.praca}</span>{uf && <span className="text-[12px] font-normal text-faint">{uf}</span>}
          </p>
          <span className="num shrink-0 rounded-full bg-chip px-2.5 py-0.5 text-[12px] font-semibold" title="Conversão: executados por contatos">
            {pct(g.taxa_conversao)}
          </span>
        </div>

        {largo ? (
          <div className="mt-1 grid flex-1 gap-x-8 gap-y-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <p className="num font-display text-[40px] font-bold leading-tight tracking-[-0.045em]">{reais(g.faturado)}</p>
              <p className="text-[12px] text-soft">faturado · ticket <span className="num">{reais(g.ticket_medio)}</span></p>
              {g.faturado_anteriores > 0 && <p className="num text-[11.5px] text-faint">{divisaoFaturado(g, per)}</p>}
              {funil}
            </div>
            <div className="flex min-w-0 flex-col justify-end gap-2">
              {g.marcas.map((m) => (
                <div key={m.marca_id} className="min-w-0 rounded-[18px] bg-surface-2 px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-medium"><Ponto cor={cores.get(m.marca_id)} /><span className="truncate">{m.marca}</span></p>
                    <p className="num font-display text-[17px] font-semibold tracking-[-0.02em]">{reais(m.faturado)}</p>
                  </div>
                  <p className="num mt-0.5 truncate text-[11.5px] text-faint">
                    {n(m.chamados)} contatos · {n(m.os_qtd)} executados · {pct(m.taxa_conversao)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <p className="num mt-1 font-display text-[30px] font-bold leading-tight tracking-[-0.04em]">{reais(g.faturado)}</p>
            <p className="text-[12px] text-soft">faturado · ticket <span className="num">{reais(g.ticket_medio)}</span></p>
              {g.faturado_anteriores > 0 && <p className="num text-[11.5px] text-faint">{divisaoFaturado(g, per)}</p>}
            {funil}
            <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
              {g.marcas.map((m) => (
                <div key={m.marca_id} className="min-w-0 rounded-2xl bg-surface-2 px-3 py-2">
                  <p className="flex min-w-0 items-center gap-1.5 text-[12px] text-soft"><Ponto cor={cores.get(m.marca_id)} /><span className="truncate">{m.marca}</span></p>
                  <p className="num font-display text-[14.5px] font-semibold tracking-[-0.02em]">{reais(m.faturado)}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </Link>
    </motion.div>
  )
}

function DetalhePraca({ g, cores, fechar }: { g: Grupo; cores: Map<string, string | null>; fechar?: string }) {
  const segmentos = DISTRIBUICAO.map(([campo, st]) => ({ st, v: Number(g[campo]) })).filter((s) => s.v > 0)
  const ref = useRef<HTMLDivElement>(null)
  // abriu pelo clique num container: traz o detalhe para a vista (no celular ele fica lá embaixo)
  useEffect(() => {
    if (!fechar) return
    const t = window.setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 340)
    return () => window.clearTimeout(t)
  }, [fechar])
  return (
    <motion.div ref={ref} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={suave} className="overflow-hidden">
      <section className={`${fechar ? 'mt-3' : ''} rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6`}>
        <header className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-[16px] font-semibold tracking-[-0.01em]">{g.praca} em detalhe</h3>
            <p className="mt-0.5 text-[12.5px] text-faint">Contatos do período por situação atual · marcas lado a lado</p>
          </div>
          {fechar && (
            <Link href={fechar} scroll={false} className="grid size-8 shrink-0 place-items-center rounded-full bg-chip text-soft hover:text-fg" aria-label="Fechar detalhe">
              <X size={15} />
            </Link>
          )}
        </header>

        {/* distribuição por situação */}
        <div className="flex h-3 w-full gap-[3px] overflow-hidden rounded-full bg-chip" role="img"
          aria-label={segmentos.map((s) => `${rotuloSeg(s.st)}: ${s.v}`).join(', ') || 'Sem contatos'}>
          {segmentos.map((s) => (
            <motion.span key={s.st} className="h-full first:rounded-l-full last:rounded-r-full" style={{ background: `var(--st-${s.st})` } as CSSProperties}
              initial={{ width: 0 }} animate={{ width: `${(100 * s.v) / Math.max(g.chamados, 1)}%` }} transition={suave} />
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px]">
          {segmentos.map((s) => (
            <li key={s.st} className="flex items-center gap-1.5 text-soft">
              <Ponto cor={`var(--st-${s.st})`} />{rotuloSeg(s.st)}<b className="num font-semibold text-fg">{n(s.v)}</b>
            </li>
          ))}
        </ul>

        {/* marcas */}
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
          {g.marcas.map((m) => (
            <div key={m.marca_id} className={`rounded-[20px] bg-surface-2 p-4 ${g.marcas.length === 1 ? 'md:col-span-2' : ''}`}>
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 font-display text-[14.5px] font-semibold"><Ponto cor={cores.get(m.marca_id)} />{m.marca}</p>
                <p className="num font-display text-[20px] font-bold tracking-[-0.03em]">{reais(m.faturado)}</p>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2.5 text-[12px] sm:grid-cols-4">
                <Dado l="Contatos" v={n(m.chamados)} />
                <Dado l="Agendados" v={n(naAgenda(m))} />
                <Dado l="Executados" v={n(m.os_qtd)} />
                <Dado l="Conversão" v={pct(m.taxa_conversao)} />
                <Dado l="Ticket" v={reais(m.ticket_medio)} />
                <Dado l="A receber" v={reais(m.a_receber)} tom={m.a_receber > 0 ? 'text-warning' : ''} />
                <Dado l="Recusados" v={n(m.cancelados)} />
                <Dado l="Terceirizado" v={reais(m.receita_terceirizado)} />
              </dl>
            </div>
          ))}
        </div>
      </section>
    </motion.div>
  )
}

function Dado({ l, v, tom = '' }: { l: string; v: string; tom?: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-faint">{l}</dt>
      <dd className={`num truncate text-[13.5px] font-semibold ${tom}`}>{v}</dd>
    </div>
  )
}

/* ---------------------------------------------------------------- rankings */

function Rankings({ rankings, rede }: { rankings: Partial<Record<AbaRanking, LinhaRanking[]>>; rede: boolean }) {
  const abas = ABAS.filter((a) => rankings[a.v] && (rede || a.v !== 'praca'))
  const [aba, setAba] = useState<AbaRanking>(abas[0]?.v ?? 'atendente')
  const linhas = (rankings[aba] ?? []).filter((r) => r.chamados > 0 || r.faturado > 0).slice(0, 8)
  const max = Math.max(1, ...linhas.map((r) => r.faturado))
  return (
    <section className="min-w-0 rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">Ranking</h2>
        <p className="text-[12.5px] text-faint">por faturado no período</p>
      </header>
      <div className="no-scrollbar -mx-1 mb-3 overflow-x-auto px-1">
        <div role="tablist" className="inline-flex rounded-full bg-chip p-[3px]">
          {abas.map((a) => (
            <button key={a.v} role="tab" type="button" aria-selected={aba === a.v} onClick={() => setAba(a.v)}
              className={`relative flex h-8 items-center whitespace-nowrap rounded-full px-3.5 text-[12.5px] transition-colors ${aba === a.v ? 'font-semibold text-fg' : 'text-soft hover:text-fg'}`}>
              {aba === a.v && (
                <motion.span layoutId="aba-ranking" className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                  transition={{ type: 'spring', stiffness: 520, damping: 40 }} />
              )}
              <span className="relative">{a.l}</span>
            </button>
          ))}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.ol key={aba} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}
          className="flex flex-col">
          {linhas.length ? linhas.map((r, i) => (
            <li key={r.chave} className={`grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-2xl px-2 py-[7px] ${i === 0 ? 'bg-surface-2' : ''}`}>
              <span className={`num grid size-7 place-items-center rounded-full text-[12px] font-semibold ${i === 0 ? 'bg-ink text-on-ink' : 'text-faint'}`}>{i + 1}</span>
              <div className="min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={`truncate text-[13.5px] ${i === 0 ? 'font-semibold' : 'font-medium'}`}>{r.nome ?? 'Sem nome'}</p>
                  <p className="num shrink-0 text-[11.5px] text-faint">{n(r.executados)}/{n(r.chamados)} · {pct(r.taxa_conversao, 0)}</p>
                </div>
                <div className="mt-1.5 h-[6px] w-full overflow-hidden rounded-full bg-chip">
                  <motion.span className={`block h-full rounded-full ${i === 0 ? 'bg-primary' : 'bg-[color-mix(in_srgb,var(--foreground)_28%,transparent)]'}`}
                    initial={{ width: 0 }} animate={{ width: `${Math.max(2, (100 * r.faturado) / max)}%` }} transition={{ ...suave, delay: i * 0.03 }} />
                </div>
              </div>
              <p className={`num w-[84px] text-right font-display tracking-[-0.02em] ${i === 0 ? 'text-[15px] font-bold' : 'text-[13.5px] font-semibold'}`}>{reais(r.faturado)}</p>
            </li>
          )) : (
            <li className="py-10 text-center text-[13px] text-soft">Sem dados no período</li>
          )}
        </motion.ol>
      </AnimatePresence>
    </section>
  )
}

/** Hoje × ontem lado a lado (período Hoje). */
function HojeOntem({ hoje, hojeAgenda, ontem, ontemAgenda }: {
  hoje: { chamados: number; executados: number; faturado: number }; hojeAgenda: number
  ontem: { chamados: number; executados: number; faturado: number }; ontemAgenda: number
}) {
  const linhas = [
    { l: 'Faturado', h: hoje.faturado, o: ontem.faturado, fmt: reais, cor: 'var(--primary)' },
    { l: 'Contatos', h: hoje.chamados, o: ontem.chamados, fmt: n, cor: 'color-mix(in srgb, var(--foreground) 45%, transparent)' },
    { l: 'Agendados', h: hojeAgenda, o: ontemAgenda, fmt: n, cor: 'var(--st-agendado)' },
    { l: 'Executados', h: hoje.executados, o: ontem.executados, fmt: n, cor: 'var(--st-executado)' },
  ]
  return (
    <section className="rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6" data-testid="hoje-ontem">
      <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">Hoje × ontem</h2>
      <p className="mt-0.5 text-[12.5px] text-faint">Até agora hoje, comparado com o dia de ontem inteiro</p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {linhas.map((x) => {
          const max = Math.max(x.h, x.o, 1)
          return (
            <div key={x.l} className="min-w-0">
              <p className="text-[12.5px] font-medium text-soft">{x.l}</p>
              <div className="mt-1.5 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-[44px] shrink-0 text-[11.5px] font-semibold">Hoje</span>
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-chip"><span className="block h-full rounded-full" style={{ width: `${Math.max(2, (100 * x.h) / max)}%`, background: x.cor }} /></span>
                  <span className="num w-[84px] shrink-0 text-right text-[13px] font-semibold">{x.fmt(x.h)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-[44px] shrink-0 text-[11.5px] text-faint">Ontem</span>
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-chip"><span className="block h-full rounded-full opacity-45" style={{ width: `${Math.max(2, (100 * x.o) / max)}%`, background: x.cor }} /></span>
                  <span className="num w-[84px] shrink-0 text-right text-[13px] text-soft">{x.fmt(x.o)}</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** Atualiza sozinho: ao voltar para o app (depois de 1 min) e a cada 5 min com a tela aberta. */
function AtualizaSozinho() {
  const router = useRouter()
  const [hora, setHora] = useState(() => new Date())
  const ultima = useRef(0)
  const atualizar = () => { ultima.current = Date.now(); setHora(new Date()); router.refresh() }
  useEffect(() => {
    ultima.current = Date.now()
    const vai = () => { ultima.current = Date.now(); setHora(new Date()); router.refresh() }
    const aoVoltar = () => { if (document.visibilityState === 'visible' && Date.now() - ultima.current > 60_000) vai() }
    const t = setInterval(() => { if (document.visibilityState === 'visible') vai() }, 5 * 60_000)
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoVoltar)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', aoVoltar); window.removeEventListener('focus', aoVoltar) }
  }, [router])
  return (
    <button type="button" onClick={atualizar}
      className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-faint transition-colors hover:text-fg" data-testid="atualizar-painel">
      <RefreshCw size={12} /> <span suppressHydrationWarning>atualizado às {hora.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}</span> · atualizar
    </button>
  )
}

/** O dia de amanhã: visitas já agendadas, por base (viatura). */
export type VisitaHoje = { praca_id: string; marca_id: string; status: string; agendado_hora: string | null; tecnico_id: string | null }

/** Visitas marcadas para hoje, por viatura: quantas faltam, quantas estão no local e quantas já foram feitas. */
function HojeAgenda({ data, visitas, bases, pracaSel }: {
  data: string
  visitas: VisitaHoje[]
  bases: { id: string; nome: string }[]
  pracaSel: string | null
}) {
  const linhas = bases
    .filter((b) => !pracaSel || b.id === pracaSel)
    .map((b) => {
      const vs = visitas.filter((v) => v.praca_id === b.id)
      const aguardando = vs.filter((v) => v.status === 'agendado')
      const noLocal = vs.filter((v) => v.status === 'no_local').length
      const feitas = vs.filter((v) => v.status === 'executado').length
      const manha = aguardando.filter((v) => v.agendado_hora && v.agendado_hora < '12:00').length
      const tarde = aguardando.filter((v) => v.agendado_hora && v.agendado_hora >= '12:00' && v.agendado_hora < '18:00').length
      const noite = aguardando.filter((v) => v.agendado_hora && v.agendado_hora >= '18:00').length
      return {
        ...b, total: vs.length, aguardando: aguardando.length, noLocal, feitas,
        outras: vs.length - aguardando.length - noLocal - feitas,
        horarios: [manha && `${manha} manhã`, tarde && `${tarde} tarde`, noite && `${noite} noite`].filter(Boolean).join(', '),
      }
    })
    .sort((a, b) => b.aguardando - a.aguardando || b.total - a.total)
  const total = linhas.reduce((a, l) => a + l.total, 0)
  const faltam = linhas.reduce((a, l) => a + l.aguardando, 0)
  const pct = (v: number, t: number) => `${t ? (100 * v) / t : 0}%`
  return (
    <section className="rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6" data-testid="painel-hoje-agenda">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">Hoje · {ddmm(data)}</h2>
          <p className="mt-0.5 text-[12.5px] text-faint">Visitas agendadas para hoje, por viatura · {n(total)} no total</p>
        </div>
        <p className="shrink-0 text-right">
          <span className="num block font-display text-[30px] font-bold leading-none tracking-[-0.04em]">{n(faltam)}</span>
          <span className="text-[12px] text-soft">aguardando visita</span>
        </p>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
        {linhas.filter((l) => l.total).map((l) => (
          <div key={l.id} className="min-w-0 rounded-[18px] bg-surface-2 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex min-w-0 items-center gap-2 text-[13.5px] font-semibold">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[color-mix(in_srgb,var(--st-agendado)_14%,transparent)] text-[var(--st-agendado)]" aria-hidden><Truck size={15} strokeWidth={2.2} /></span>
                <span className="truncate">{l.nome}</span>
              </p>
              <span className="num shrink-0 text-right">
                <b className="font-display text-[22px] font-bold leading-none tracking-[-0.03em]">{n(l.aguardando)}</b>
                <span className="text-[11.5px] text-soft"> de {n(l.total)}</span>
              </span>
            </div>
            {/* barra: feitas (verde) · no local (roxo) · aguardando (azul) · não fecharam (cinza) */}
            <div className="mt-2.5 flex h-2 overflow-hidden rounded-full bg-chip">
              <span className="h-full bg-[var(--st-executado)]" style={{ width: pct(l.feitas, l.total) }} />
              <span className="h-full bg-[var(--st-no_local)]" style={{ width: pct(l.noLocal, l.total) }} />
              <span className="h-full bg-[var(--st-agendado)]" style={{ width: pct(l.aguardando, l.total) }} />
            </div>
            <p className="num mt-2 text-[11.5px] text-soft">
              {[
                l.aguardando && `${l.aguardando} aguardando${l.horarios ? ` (${l.horarios})` : ''}`,
                l.noLocal && `${l.noLocal} no local`,
                l.feitas && `${l.feitas} feita${l.feitas > 1 ? 's' : ''}`,
                l.outras && `${l.outras} não fecharam`,
              ].filter(Boolean).join(' · ')}
            </p>
          </div>
        ))}
      </div>
      {linhas.some((l) => !l.total) && (
        <p className="mt-3 text-[12.5px] text-faint">
          {total ? 'Nada agendado para hoje: ' : 'Nada agendado para hoje'}{total ? linhas.filter((l) => !l.total).map((l) => l.nome).join(', ') : ''}
        </p>
      )}
    </section>
  )
}

function Amanha({ data, visitas, bases, pracaSel }: {
  data: string
  visitas: { praca_id: string; agendado_hora: string | null; tecnico_id: string | null }[]
  bases: { id: string; nome: string }[]
  pracaSel: string | null
}) {
  const linhas = bases
    .filter((b) => !pracaSel || b.id === pracaSel)
    .map((b) => {
      const vs = visitas.filter((v) => v.praca_id === b.id)
      const manha = vs.filter((v) => v.agendado_hora && v.agendado_hora < '12:00').length
      const tarde = vs.filter((v) => v.agendado_hora && v.agendado_hora >= '12:00' && v.agendado_hora < '18:00').length
      const noite = vs.filter((v) => v.agendado_hora && v.agendado_hora >= '18:00').length
      const tecnicos = new Set(vs.map((v) => v.tecnico_id).filter(Boolean)).size
      return { ...b, total: vs.length, manha, tarde, noite, semHora: vs.length - manha - tarde - noite, tecnicos }
    })
    .sort((a, b) => b.total - a.total)
  const total = linhas.reduce((a, l) => a + l.total, 0)
  const max = Math.max(1, ...linhas.map((l) => l.total))
  return (
    <section className="rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6" data-testid="painel-amanha">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">Amanhã · {ddmm(data)}</h2>
          <p className="mt-0.5 text-[12.5px] text-faint">Visitas já agendadas para amanhã, por viatura</p>
        </div>
        <p className="shrink-0 text-right">
          <span className="num block font-display text-[30px] font-bold leading-none tracking-[-0.04em]">{n(total)}</span>
          <span className="text-[12px] text-soft">visitas</span>
        </p>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
        {linhas.filter((l) => l.total).map((l) => (
          <div key={l.id} className="min-w-0 rounded-[18px] bg-surface-2 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex min-w-0 items-center gap-2 text-[13.5px] font-semibold">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[color-mix(in_srgb,var(--st-agendado)_14%,transparent)] text-[var(--st-agendado)]" aria-hidden><Truck size={15} strokeWidth={2.2} /></span>
                <span className="truncate">{l.nome}</span>
              </p>
              <span className="num font-display text-[22px] font-bold leading-none tracking-[-0.03em]">{n(l.total)}</span>
            </div>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-chip">
              <span className="block h-full rounded-full bg-[var(--st-agendado)]" style={{ width: `${l.total ? Math.max(4, (100 * l.total) / max) : 0}%` }} />
            </div>
            <p className="num mt-2 text-[11.5px] text-soft">
              {[l.manha && `${l.manha} manhã`, l.tarde && `${l.tarde} tarde`, l.noite && `${l.noite} noite`, l.semHora && `${l.semHora} sem hora`].filter(Boolean).join(' · ')}
              {l.tecnicos > 0 && ` · ${l.tecnicos} técnico${l.tecnicos > 1 ? 's' : ''}`}
            </p>
          </div>
        ))}
      </div>
      {linhas.some((l) => !l.total) && (
        <p className="mt-3 text-[12.5px] text-faint">
          {total ? 'Nada agendado ainda: ' : 'Nada agendado ainda para amanhã'}{total ? linhas.filter((l) => !l.total).map((l) => l.nome).join(', ') : ''}
        </p>
      )}
    </section>
  )
}

/** "R$ 1.650 de chamados de hoje · R$ 2.373 de dias anteriores" (só quando há serviço de chamado antigo). */
function divisaoFaturado(t: { faturado: number; faturado_anteriores: number }, per: string): string | null {
  if (!t.faturado_anteriores) return null
  const doPeriodo = per === 'hoje' ? 'de hoje' : per === 'ontem' ? 'de ontem' : 'do período'
  return `${reais(t.faturado - t.faturado_anteriores)} de chamados ${doPeriodo} · ${reais(t.faturado_anteriores)} de dias anteriores`
}
