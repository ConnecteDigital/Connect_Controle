'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'motion/react'
import { Download, MessageCircle, Phone, Truck } from 'lucide-react'
import { Kpi, Ponto, btn, chipFiltro } from '@/components/ui'
import { FiltroPeriodo } from '@/components/FiltroPeriodo'
import type { ChavePeriodo } from '@/lib/domain/periodo'
import type { DadosRelatorio, LinhaGrupo, StatusPerda } from '@/lib/db/relatorios'
import type { LinhaZona } from '@/lib/db/zonas'
import { n, pct, reais, taxa } from '../painel/formato'
import { STATUS_PERDA } from './rotulos'
import { baixarCsv, montaCsv } from './csv'

/* =====================================================================
   Relatórios (master, financeiro, visualizador). Só apresentação: os
   dados chegam agregados do servidor. Filtros na URL:
   ?p=<atalho|custom>&de=&ate=&praca=<id|todas>&m=<marca>
   ===================================================================== */

export type PeriodoRel = ChavePeriodo

export interface PropsRelatorios {
  base: string
  per: PeriodoRel
  inicio: string
  fim: string
  /** "01/11/2026 a 30/11/2026" */
  periodoTexto: string
  pracaSel: string | null
  marcaSel: string | null
  pracas: { id: string; nome: string }[]
  marcas: { id: string; nome: string; cor: string | null }[]
  dados: DadosRelatorio
  /** divisão por zona (só praças com zonas — Rio) */
  zonas?: LinhaZona[] | null
}

const suave = { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] } as const
const barra = (v: number, max: number) => `${max > 0 ? Math.max(1.5, (100 * v) / max) : 0}%`

export function Relatorios(props: PropsRelatorios) {
  const { base, per, pracaSel, marcaSel, pracas, marcas, dados } = props
  const href = (mud: { praca?: string | null; m?: string | null }) => {
    const q = new URLSearchParams()
    q.set('p', per)
    if (per === 'custom') { q.set('de', props.inicio); q.set('ate', props.fim) }
    const pr = mud.praca !== undefined ? mud.praca : pracaSel
    q.set('praca', pr ?? 'todas')
    const m = mud.m !== undefined ? mud.m : marcaSel
    if (m) q.set('m', m)
    return `${base}?${q.toString()}`
  }

  const pracaNome = pracas.find((p) => p.id === pracaSel)?.nome ?? 'Rede toda'
  const marcaNome = marcas.find((m) => m.id === marcaSel)?.nome ?? 'Todas as marcas'
  const t = dados.totais

  const exportar = () => {
    const csv = montaCsv(dados, { periodo: props.periodoTexto, praca: pracaNome, marca: marcaNome }, (id) => pracas.find((p) => p.id === id)?.nome ?? id)
    const nomePraca = pracaNome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    baixarCsv(csv, `relatorio_${nomePraca}_${props.inicio}_${props.fim}.csv`)
  }

  return (
    <div className="flex flex-col gap-3.5 pb-4">
      {/* ------------------------------------------------------------ cabeçalho */}
      <header className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div className="min-w-0">
          <h1 className="font-display text-[30px] font-bold leading-[1.04] tracking-[-0.04em] sm:text-[40px]">
            Relatórios.<br />
            <span className="text-faint">{pracaNome}{marcaSel ? ` · ${marcaNome}` : ''}.</span>
          </h1>
          <p className="num mt-2 text-[13.5px] text-soft">{props.periodoTexto} · {n(t.contatos)} contatos analisados</p>
        </div>
        <button type="button" onClick={exportar} className={`${btn.primario} ${btn.grande}`} disabled={!t.contatos}>
          <Download size={16} strokeWidth={2.25} />Exportar CSV
        </button>
      </header>

      {/* ------------------------------------------------------------ filtros */}
      <div className="flex flex-col gap-2.5 rounded-[26px] bg-surface p-3 shadow-sombra sm:p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <FiltroPeriodo chave={per} de={props.inicio} ate={props.fim} limpar={[]} />
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <Link href={href({ m: null })} scroll={false} className={chipFiltro(!marcaSel)}>Todas</Link>
            {marcas.map((m) => (
              <Link key={m.id} href={href({ m: m.id })} scroll={false} className={chipFiltro(marcaSel === m.id)}><Ponto cor={m.cor} />{m.nome}</Link>
            ))}
          </div>
        </div>


        <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 sm:-mx-3.5 sm:px-3.5">
          <Link href={href({ praca: null })} scroll={false} className={chipFiltro(!pracaSel)}>Rede toda</Link>
          {pracas.map((p) => (
            <Link key={p.id} href={href({ praca: p.id })} scroll={false} className={chipFiltro(pracaSel === p.id)}>{p.nome}</Link>
          ))}
        </div>
      </div>

      {/* ------------------------------------------------------------ resumo */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Contatos" valor={n(t.contatos)} detalhe={`${n(t.cancelados)} recusados`} />
        <Kpi label="Executados" valor={n(t.executados)} detalhe={`${n(t.os)} OS`} />
        <Kpi label="Conversão" valor={pct(taxa(t.executados, t.contatos))} detalhe="viraram serviço" />
        <Kpi label="Faturado" valor={reais(t.faturado)} destaque detalhe={t.os ? `ticket ${reais(t.faturado / t.os)}` : 'sem OS'} />
      </div>

      {t.contatos === 0 ? (
        <section className="rounded-[26px] bg-surface px-6 py-16 text-center shadow-sombra">
          <p className="font-display text-[16px] font-semibold">Nenhum contato no período</p>
          <p className="mt-1 text-[13px] text-soft">Troque o período, a praça ou a marca.</p>
        </section>
      ) : (
        <>
          <Funil f={dados.funil} />
          {!pracaSel && dados.porBase.length > 1 && <PorBase linhas={dados.porBase} pracas={pracas} />}
          {props.zonas && <PorZona linhas={props.zonas} />}
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3.5 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-3.5">
              <MotivosPerda perdas={dados.perdas} contatos={t.contatos} />
              <PorProblema problemas={dados.problemas} />
            </div>
            <div className="flex min-w-0 flex-col gap-3.5">
              <PorTurno turnos={dados.turnos} />
              <PorCanal canais={dados.canais} />
              <Terceirizados lista={dados.terceirizados} />
            </div>
          </div>
        </>
      )}
    </div>
  )
}

/* ====================================================================== */

function Secao({ titulo, sub, acao, children, className = '' }: { titulo: string; sub?: ReactNode; acao?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6 ${className}`}>
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">{titulo}</h2>
          {sub && <p className="mt-0.5 text-[12.5px] text-faint">{sub}</p>}
        </div>
        {acao}
      </header>
      {children}
    </section>
  )
}

function Funil({ f }: { f: DadosRelatorio['funil'] }) {
  const etapas = [
    { nome: 'Contatos', v: f.contatos, ant: f.contatos, cor: 'var(--st-chamado)' },
    { nome: 'Agendados', v: f.agendados, ant: f.contatos, cor: 'var(--st-agendado)' },
    { nome: 'No local', v: f.no_local, ant: f.agendados, cor: 'var(--st-no_local)' },
    { nome: 'Executados', v: f.executados, ant: f.no_local, cor: 'var(--st-executado)' },
  ]
  return (
    <Secao titulo="Funil" sub="Até onde os contatos do período chegaram">
      <div className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-4 md:gap-x-0">
        {etapas.map((e, i) => (
          <div key={e.nome} className="relative min-w-0 md:px-4 md:first:pl-0 md:last:pr-0">
            {i > 0 && <span className="absolute inset-y-1 left-0 hidden w-px bg-line md:block" />}
            <div className="flex items-baseline justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[12.5px] text-soft"><Ponto cor={e.cor} />{e.nome}</p>
              {i > 0 && (
                <span className="num rounded-full bg-chip px-2 py-0.5 text-[11.5px] font-semibold" title={`da etapa anterior (${etapas[i - 1].nome.toLowerCase()})`}>
                  {pct(taxa(e.v, e.ant), 0)}
                </span>
              )}
            </div>
            <p className="num mt-1 font-display text-[30px] font-bold leading-tight tracking-[-0.04em]">{n(e.v)}</p>
            <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-chip">
              <motion.span className="block h-full rounded-full" style={{ background: e.cor }}
                initial={{ width: 0 }} animate={{ width: barra(e.v, f.contatos) }} transition={{ ...suave, delay: i * 0.06 }} />
            </div>
            <p className="num mt-1.5 text-[12px] text-faint">{i === 0 ? 'base' : `${pct(taxa(e.v, f.contatos))} dos contatos`}</p>
          </div>
        ))}
      </div>
    </Secao>
  )
}

function MotivosPerda({ perdas, contatos }: { perdas: DadosRelatorio['perdas']; contatos: number }) {
  const [aba, setAba] = useState<StatusPerda>('cancelado')
  const atual = perdas.find((p) => p.status === aba)
  const motivos = atual?.motivos.slice(0, 8) ?? []
  const resto = (atual?.motivos.slice(8) ?? []).reduce((a, m) => a + m.qtd, 0)
  const max = Math.max(1, ...motivos.map((m) => m.qtd))
  return (
    <Secao titulo="Motivos de perda" sub={`${STATUS_PERDA[aba].dica} · ${pct(taxa(atual?.total ?? 0, contatos))} dos contatos`}>
      <div className="no-scrollbar -mx-1 mb-4 overflow-x-auto px-1">
        <div role="tablist" className="inline-flex rounded-full bg-chip p-[3px]">
          {perdas.map((p) => (
            <button key={p.status} type="button" role="tab" aria-selected={aba === p.status} onClick={() => setAba(p.status)}
              className={`relative flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12.5px] transition-colors ${aba === p.status ? 'font-semibold text-fg' : 'text-soft hover:text-fg'}`}>
              {aba === p.status && (
                <motion.span layoutId="aba-perda" className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_2px_rgba(0,0,0,.08)]" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />
              )}
              <span className="relative">{STATUS_PERDA[p.status].curto}</span>
              <span className="num relative text-faint">{n(p.total)}</span>
            </button>
          ))}
        </div>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.ul key={aba} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }} className="flex flex-col gap-3">
          {motivos.length ? motivos.map((m, i) => (
            <li key={m.nome} className="min-w-0">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className={`truncate ${m.nome === 'Sem motivo informado' ? 'text-soft italic' : 'font-medium'}`}>{m.nome}</span>
                <span className="num shrink-0 text-soft"><b className="font-semibold text-fg">{n(m.qtd)}</b> · {pct(taxa(m.qtd, atual!.total), 0)}</span>
              </div>
              <div className="mt-1.5 h-[6px] overflow-hidden rounded-full bg-chip">
                <motion.span className="block h-full rounded-full" style={{ background: `var(--st-${aba})` }}
                  initial={{ width: 0 }} animate={{ width: barra(m.qtd, max) }} transition={{ ...suave, delay: i * 0.03 }} />
              </div>
            </li>
          )) : <li className="py-8 text-center text-[13px] text-soft">Nada aqui no período.</li>}
          {resto > 0 && <li className="num text-[12px] text-faint">+ {n(resto)} em outros motivos</li>}
        </motion.ul>
      </AnimatePresence>
    </Secao>
  )
}

/** Linha de grupo: nome e faturado, barra de contatos, números embaixo. */
function LinhaG({ g, max, i }: { g: LinhaGrupo; max: number; i: number }) {
  return (
    <li className="min-w-0 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[13px] font-medium">{g.nome}</span>
        <span className="num shrink-0 font-display text-[14px] font-semibold tracking-[-0.02em]">{reais(g.faturado)}</span>
      </div>
      <div className="mt-1.5 h-[6px] overflow-hidden rounded-full bg-chip">
        <motion.span className="block h-full rounded-full bg-[color-mix(in_srgb,var(--foreground)_30%,transparent)]"
          initial={{ width: 0 }} animate={{ width: barra(g.contatos, max) }} transition={{ ...suave, delay: i * 0.03 }} />
      </div>
      <div className="num mt-1 flex justify-between gap-3 text-[12px] text-soft">
        <span className="truncate"><b className="font-semibold text-fg">{n(g.contatos)}</b> contatos · {n(g.executados)} executados</span>
        <span className="shrink-0 text-faint">conv. {pct(taxa(g.executados, g.contatos))}</span>
      </div>
    </li>
  )
}

function PorTurno({ turnos }: { turnos: LinhaGrupo[] }) {
  const max = Math.max(1, ...turnos.map((g) => g.contatos))
  return (
    <Secao titulo="Por turno" sub="Pelo horário em que o contato chegou">
      <ul className="flex flex-col divide-y divide-line">
        {turnos.map((g, i) => <LinhaG key={g.chave} g={g} max={max} i={i} />)}
      </ul>
    </Secao>
  )
}

function PorCanal({ canais }: { canais: LinhaGrupo[] }) {
  const total = canais.reduce((a, g) => a + g.contatos, 0)
  const cor = (c: string) => (c === 'whatsapp' ? 'var(--st-executado)' : 'var(--st-agendado)')
  return (
    <Secao titulo="Por canal" sub="Por onde o cliente chamou">
      <div className="flex h-3 w-full gap-[3px] overflow-hidden rounded-full" role="img"
        aria-label={canais.map((g) => `${g.nome}: ${g.contatos}`).join(', ')}>
        {canais.map((g) => (
          <motion.span key={g.chave} className="h-full first:rounded-l-full last:rounded-r-full" style={{ background: cor(g.chave) }}
            initial={{ width: 0 }} animate={{ width: barra(g.contatos, total) }} transition={suave} />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {canais.map((g) => (
          <div key={g.chave} className="min-w-0 rounded-[18px] bg-surface-2 p-3.5">
            <p className="flex items-center gap-1.5 text-[12.5px] text-soft">
              {g.chave === 'whatsapp' ? <MessageCircle size={14} style={{ color: cor(g.chave) }} /> : <Phone size={14} style={{ color: cor(g.chave) }} />}
              {g.nome}
            </p>
            <p className="num mt-0.5 font-display text-[24px] font-bold tracking-[-0.035em]">{pct(taxa(g.contatos, total), 0)}</p>
            <p className="num truncate text-[12px] text-soft">{n(g.contatos)} contatos · conv. {pct(taxa(g.executados, g.contatos))}</p>
            <p className="num truncate text-[12px] text-soft">{reais(g.faturado)} faturado</p>
          </div>
        ))}
      </div>
    </Secao>
  )
}

function PorProblema({ problemas }: { problemas: LinhaGrupo[] }) {
  const [todos, setTodos] = useState(false)
  const lista = todos ? problemas : problemas.slice(0, 8)
  const max = Math.max(1, ...problemas.map((g) => g.contatos))
  return (
    <Secao titulo="Por problema" sub="O que entupiu · ordenado por contatos"
      acao={problemas.length > 8 ? (
        <button type="button" onClick={() => setTodos((v) => !v)} className={`${btn.fantasma} ${btn.pequeno} -mr-2 -mt-1`}>
          {todos ? 'Ver menos' : `Ver todos (${problemas.length})`}
        </button>
      ) : undefined}>
      <ul className="flex flex-col divide-y divide-line">
        {lista.map((g, i) => <LinhaG key={g.chave} g={g} max={max} i={i} />)}
      </ul>
    </Secao>
  )
}

function Terceirizados({ lista }: { lista: DadosRelatorio['terceirizados'] }) {
  const tot = lista.reduce((a, t) => ({ qtd: a.qtd + t.qtd, valor: a.valor + t.valor, receita: a.receita + t.receita }), { qtd: 0, valor: 0, receita: 0 })
  return (
    <Secao titulo="Terceirizados" sub="Serviços passados a parceiros · a empresa fica com a parte combinada (padrão 50%)">
      {lista.length ? (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_44px_88px_88px] gap-x-3 px-1 pb-2 text-[11.5px] text-faint sm:grid-cols-[minmax(0,1fr)_60px_110px_110px]">
            <span>Parceiro</span><span className="text-right">Serv.</span><span className="text-right">Valor</span><span className="text-right">Nossa parte</span>
          </div>
          <ul className="flex flex-col">
            {lista.map((t) => (
              <li key={t.parceiro} className="grid grid-cols-[minmax(0,1fr)_44px_88px_88px] items-center gap-x-3 border-t border-line px-1 py-2.5 text-[13px] sm:grid-cols-[minmax(0,1fr)_60px_110px_110px]">
                <span className="truncate font-medium">{t.parceiro}</span>
                <span className="num text-right text-soft">{n(t.qtd)}</span>
                <span className="num text-right text-soft">{reais(t.valor)}</span>
                <span className="num text-right font-semibold">{reais(t.receita)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 grid grid-cols-[minmax(0,1fr)_44px_88px_88px] items-center gap-x-3 rounded-2xl bg-surface-2 px-3 py-3 text-[13px] sm:grid-cols-[minmax(0,1fr)_60px_110px_110px]">
            <span className="font-semibold">Total</span>
            <span className="num text-right font-semibold">{n(tot.qtd)}</span>
            <span className="num text-right font-semibold">{reais(tot.valor)}</span>
            <span className="num text-right font-display text-[15px] font-bold">{reais(tot.receita)}</span>
          </div>
        </>
      ) : (
        <p className="py-8 text-center text-[13px] text-soft">Nenhum serviço terceirizado no período.</p>
      )}
    </Secao>
  )
}

const CORES_ZONA = ['#2563eb', '#16a34a', '#ea580c', '#9333ea', '#0891b2', '#db2777']

function PorZona({ linhas }: { linhas: LinhaZona[] }) {
  const max = Math.max(1, ...linhas.map((l) => l.total))
  const cols: { k: keyof LinhaZona['por']; l: string; cor: string }[] = [
    { k: 'aprovado', l: 'Executados', cor: 'var(--st-executado)' },
    { k: 'agendado', l: 'Agendados', cor: 'var(--st-agendado)' },
    { k: 'orcamento', l: 'Orçamento', cor: 'var(--st-orcamento)' },
    { k: 'chamado', l: 'Chamado', cor: 'var(--st-chamado)' },
    { k: 'recusado', l: 'Recusados', cor: 'var(--st-cancelado)' },
  ]
  return (
    <Secao titulo="Por zona" sub="Organização interna do Rio · pela zona marcada no chamado">
      <div className="-mx-1 overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="text-left text-[11.5px] text-faint">
              <th className="px-1 pb-2 font-medium">Zona</th>
              <th className="px-1 pb-2 text-right font-medium">Contatos</th>
              {cols.map((c) => <th key={c.k} className="px-1 pb-2 text-right font-medium">{c.l}</th>)}
              <th className="px-1 pb-2 text-right font-medium">Conversão</th>
              <th className="px-1 pb-2 text-right font-medium">Faturado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {linhas.map((z, i) => (
              <tr key={z.regiao_id ?? 'sem'}>
                <td className="px-1 py-2.5">
                  <span className="flex items-center gap-2 font-semibold">
                    <span className="size-2 rounded-full" style={{ background: z.regiao_id ? CORES_ZONA[i % CORES_ZONA.length] : 'var(--border-strong)' }} />
                    {z.nome}
                  </span>
                  <span className="mt-1.5 block h-1.5 rounded-full bg-chip">
                    <span className="block h-full rounded-full bg-primary" style={{ width: barra(z.total, max) }} />
                  </span>
                </td>
                <td className="num px-1 py-2.5 text-right font-semibold">{n(z.total)}</td>
                {cols.map((c) => <td key={c.k} className="num px-1 py-2.5 text-right text-soft">{n(z.por[c.k])}</td>)}
                <td className="num px-1 py-2.5 text-right">{pct(taxa(z.por.aprovado, z.total))}</td>
                <td className="num px-1 py-2.5 text-right font-semibold">{reais(z.faturado)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Secao>
  )
}

/** Resumo de cada base (viatura) na visão "Rede toda": o mesmo funil, compacto. */
function PorBase({ linhas, pracas }: { linhas: DadosRelatorio['porBase']; pracas: { id: string; nome: string }[] }) {
  const nome = (id: string) => pracas.find((p) => p.id === id)?.nome ?? 'Base'
  const itens: { k: 'agendados' | 'no_local' | 'executados'; l: string; cor: string }[] = [
    { k: 'agendados', l: 'Agendados', cor: 'var(--st-agendado)' },
    { k: 'no_local', l: 'No local', cor: 'var(--st-no_local)' },
    { k: 'executados', l: 'Executados', cor: 'var(--st-executado)' },
  ]
  return (
    <Secao titulo="Por base" sub="Resumo de cada viatura no período">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4" data-testid="relatorio-por-base">
        {linhas.map((b) => (
          <div key={b.praca_id} className="min-w-0 rounded-[18px] bg-surface-2 p-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
            <div className="flex items-center justify-between gap-2">
              <p className="flex min-w-0 items-center gap-2 text-[13.5px] font-semibold">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[color-mix(in_srgb,var(--primary)_14%,transparent)] text-primary-ink"><Truck size={15} strokeWidth={2.2} /></span>
                <span className="truncate">{nome(b.praca_id)}</span>
              </p>
              <span className="num shrink-0 text-[12.5px] font-semibold">{reais(b.faturado)}</span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span className="num font-display text-[24px] font-bold leading-none tracking-[-0.03em]">{n(b.contatos)}</span>
              <span className="text-[12px] text-soft">contatos</span>
              <span className="num ml-auto text-[11.5px] text-faint">conv. {pct(taxa(b.executados, b.contatos))}</span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {itens.map((i) => (
                <div key={i.k} className="min-w-0">
                  <p className="flex items-center gap-1 truncate text-[11px] text-soft"><Ponto cor={i.cor} />{i.l}</p>
                  <p className="num text-[15px] font-semibold">{n(b[i.k])}</p>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-chip">
                    <span className="block h-full rounded-full" style={{ background: i.cor, width: barra(b[i.k], b.contatos) }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Secao>
  )
}
