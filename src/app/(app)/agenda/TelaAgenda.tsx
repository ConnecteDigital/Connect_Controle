import type { CSSProperties } from 'react'
import Link from 'next/link'
import { Wrench } from 'lucide-react'
import { StatusPill } from '@/components/ui'
import { LegendaStatus, TagMarca, TecnicosHoje } from '@/components/TecnicosHoje'
import { DIA_CURTO, DIA_LONGO, ddmm, diaDaSemana } from '@/lib/db/agenda'
import { NavAgenda } from './NavAgenda'
import type { DadosAgenda, ItemAgenda } from './montar'

/** Agenda: visão Dia (linha do tempo por técnico + lista) ou Semana (7 colunas). */
export function TelaAgenda({ d, base = '/agenda' }: { d: DadosAgenda; base?: string }) {
  return (
    <div className="flex flex-col gap-3.5 pt-1.5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="font-display text-[30px] font-bold leading-[1.04] tracking-[-0.04em] sm:text-[40px]">
            Agenda
            <br />
            <span className="text-faint">{d.titulo}</span>
          </h1>
          <p className="mt-1.5 text-[13.5px] text-soft">{d.resumo}</p>
        </div>
        <NavAgenda base={base} data={d.data} hoje={d.hoje} visao={d.visao} escopo={d.escopo} rotuloMarca={d.rotuloMarca} />
      </div>

      {d.visao === 'dia' ? <VisaoDia d={d} /> : <VisaoSemana d={d} />}
    </div>
  )
}

/* ------------------------------------------------------------------ dia */

function VisaoDia({ d }: { d: DadosAgenda }) {
  const ordenados = [...d.itens].sort((a, b) => (a.hora ?? '99').localeCompare(b.hora ?? '99'))
  return (
    <>
      <section className="min-w-0 rounded-[26px] bg-surface p-5 shadow-sombra sm:px-6">
        <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">
            Técnicos {d.data === d.hoje ? 'hoje' : 'no dia'}
            <span className="ml-2.5 font-sans text-[12.5px] font-normal text-faint">{d.faixas.length} {d.faixas.length === 1 ? 'técnico' : 'técnicos'}</span>
          </h2>
          <LegendaStatus status={['agendado', 'no_local', 'executado', 'orcamento', 'cancelado']} className="hidden sm:flex" />
        </header>
        <TecnicosHoje faixas={d.faixas} visitas={d.blocos} agora={d.agora} grande />
      </section>

      <section className="min-w-0 rounded-[26px] bg-surface px-3 pb-2 pt-5 shadow-sombra sm:px-4">
        <h2 className="mb-1 px-2 font-display text-[16px] font-semibold tracking-[-0.01em]">
          Visitas do dia <span className="num ml-1.5 font-sans text-[12.5px] font-normal text-faint">{ordenados.length}</span>
        </h2>
        {ordenados.length === 0 ? (
          <p className="py-12 text-center text-[13px] text-faint">Nenhuma visita marcada neste dia.</p>
        ) : (
          <>
            <div className="hidden grid-cols-[64px_minmax(0,1.1fr)_minmax(0,1.3fr)_150px_112px] gap-4 px-3 pb-1.5 pt-2 text-[11.5px] text-faint lg:grid">
              <span>Hora</span><span>Cliente</span><span>Endereço</span><span>Técnico</span><span>Status</span>
            </div>
            <ul>
              {ordenados.map((it, i) => <li key={it.id}><LinhaDia it={it} primeira={i === 0} agora={d.agora} /></li>)}
            </ul>
          </>
        )}
      </section>
    </>
  )
}

function LinhaDia({ it, primeira, agora }: { it: ItemAgenda; primeira: boolean; agora: string | null }) {
  const atrasado = it.status === 'agendado' && !!agora && !!it.hora && it.hora < agora
  const cancelado = it.status === 'cancelado'
  return (
    <Link href={`/chamados?id=${it.id}`}
      className={`grid grid-cols-[52px_minmax(0,1fr)] items-start gap-x-3 gap-y-0.5 rounded-2xl px-3 py-3 transition-colors hover:bg-hover lg:grid-cols-[64px_minmax(0,1.1fr)_minmax(0,1.3fr)_150px_112px] lg:items-center lg:gap-4 ${primeira ? '' : 'relative before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-line'} ${cancelado ? 'opacity-60' : ''}`}>
      <span className="flex flex-col lg:row-auto">
        <span className={`num font-display text-[15px] font-semibold ${atrasado ? 'text-warning' : ''} ${it.hora ? '' : 'text-faint'}`}>{it.hora ?? '--:--'}</span>
        {atrasado && <span className="text-[10.5px] font-medium text-warning">atrasado</span>}
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className={`truncate font-semibold ${cancelado ? 'line-through decoration-1' : ''}`}>{it.cliente}</span>
          {it.marca && <TagMarca m={it.marca} />}
          <span className="ml-auto shrink-0 lg:hidden"><StatusPill status={it.status} /></span>
        </span>
        <span className="block truncate text-[12px] text-soft">
          {it.problema}<span className="lg:hidden">{it.bairro ? ` · ${it.bairro}` : ''}</span>
        </span>
        <span className={`mt-0.5 flex items-center gap-1 truncate text-[12px] lg:hidden ${it.tecnico ? 'text-soft' : 'text-warning'}`}>
          <Wrench size={11} className="shrink-0" aria-hidden />{it.tecnico ?? 'Sem técnico'}
        </span>
      </span>
      <span className="hidden min-w-0 truncate text-[12.5px] text-soft lg:block">{it.endereco || '—'}</span>
      <span className={`hidden min-w-0 items-center gap-2 text-[13px] lg:flex ${it.tecnico ? '' : 'text-warning'}`}>
        <span className={`grid size-6 shrink-0 place-items-center rounded-full font-display text-[10px] font-semibold ${it.tecnico ? 'bg-chip text-soft' : 'bg-[color-mix(in_srgb,var(--warning)_14%,transparent)]'}`}>
          {it.tecnico ? it.tecnico[0].toUpperCase() : '!'}
        </span>
        <span className="truncate">{it.tecnico ?? 'Sem técnico'}</span>
      </span>
      <span className="hidden lg:block"><StatusPill status={it.status} /></span>
    </Link>
  )
}

/* ------------------------------------------------------------------ semana */

function VisaoSemana({ d }: { d: DadosAgenda }) {
  const porDia = new Map(d.dias.map((dia) => [dia, d.itens.filter((i) => i.data === dia).sort((a, b) => (a.hora ?? '99').localeCompare(b.hora ?? '99'))]))

  // celular/tablet: dias vazios seguidos viram uma linha só
  const blocos: ({ tipo: 'dia'; dia: string } | { tipo: 'livre'; dias: string[] })[] = []
  for (const dia of d.dias) {
    const ultimo = blocos[blocos.length - 1]
    if (porDia.get(dia)?.length) blocos.push({ tipo: 'dia', dia })
    else if (ultimo?.tipo === 'livre') ultimo.dias.push(dia)
    else blocos.push({ tipo: 'livre', dias: [dia] })
  }

  return (
    <>
      {/* desktop: 7 colunas */}
      <div className="hidden grid-cols-7 gap-2.5 lg:grid">
        {d.dias.map((dia) => {
          const lista = porDia.get(dia) ?? []
          const ehHoje = dia === d.hoje
          const passou = dia < d.hoje
          return (
            <section key={dia} aria-label={`${DIA_LONGO[diaDaSemana(dia)]} ${ddmm(dia)}`}
              className={`flex min-h-[460px] min-w-0 flex-col rounded-[22px] bg-surface p-2 shadow-sombra ${ehHoje ? 'ring-2 ring-primary/35' : ''}`}>
              <header className="flex items-center justify-between gap-1 px-1.5 pb-2.5 pt-1.5">
                <div className="flex items-center gap-2">
                  <span className={`num grid size-9 place-items-center rounded-full font-display text-[17px] font-bold ${ehHoje ? 'bg-ink text-on-ink' : passou ? 'text-faint' : ''}`}>
                    {Number(dia.slice(8, 10))}
                  </span>
                  <span className="leading-tight">
                    <span className={`block text-[12.5px] font-semibold ${passou ? 'text-faint' : ''}`}>{DIA_CURTO[diaDaSemana(dia)]}</span>
                    <span className={`block text-[11px] ${ehHoje ? 'font-semibold text-primary-ink' : 'text-faint'}`}>{ehHoje ? 'Hoje' : ddmm(dia)}</span>
                  </span>
                </div>
                {lista.length > 0 && <span className="num rounded-full bg-chip px-2 py-0.5 text-[11.5px] font-semibold text-soft">{lista.length}</span>}
              </header>
              <ul className="flex flex-1 flex-col gap-1.5">
                {lista.map((it) => <li key={it.id}><CartaoSemana it={it} /></li>)}
                {!lista.length && <li className="grid flex-1 place-items-center text-[12px] text-faint">Livre</li>}
              </ul>
            </section>
          )
        })}
      </div>

      {/* celular/tablet: lista por dia */}
      <div className="flex flex-col gap-2.5 lg:hidden">
        {blocos.map((b) => {
          if (b.tipo === 'livre') {
            const ini = b.dias[0]
            const ult = b.dias[b.dias.length - 1]
            return (
              <p key={ini} className="flex items-center gap-2 rounded-full bg-chip px-4 py-2.5 text-[12.5px] text-soft">
                <span className="num">{DIA_CURTO[diaDaSemana(ini)]} {ddmm(ini)}{b.dias.length > 1 && <> – {DIA_CURTO[diaDaSemana(ult)]} {ddmm(ult)}</>}</span>
                <span className="ml-auto text-faint">{b.dias.includes(d.hoje) ? 'Hoje livre' : 'Livre'}</span>
              </p>
            )
          }
          const lista = porDia.get(b.dia) ?? []
          const ehHoje = b.dia === d.hoje
          return (
            <section key={b.dia} className={`rounded-[22px] bg-surface p-2 shadow-sombra ${ehHoje ? 'ring-2 ring-primary/35' : ''}`}>
              <header className="flex items-center gap-2.5 px-2 pb-2 pt-1.5">
                <span className={`num grid size-8 place-items-center rounded-full font-display text-[15px] font-bold ${ehHoje ? 'bg-ink text-on-ink' : 'bg-chip'}`}>{Number(b.dia.slice(8, 10))}</span>
                <h2 className="text-[13.5px] font-semibold">{DIA_LONGO[diaDaSemana(b.dia)]} <span className="num font-normal text-faint">{ddmm(b.dia)}</span></h2>
                {ehHoje && <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-primary-ink">Hoje</span>}
                <span className="num ml-auto rounded-full bg-chip px-2 py-0.5 text-[11.5px] font-semibold text-soft">{lista.length}</span>
              </header>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {lista.map((it) => <li key={it.id} className="min-w-0"><CartaoSemana it={it} largo /></li>)}
              </ul>
            </section>
          )
        })}
      </div>
    </>
  )
}

function CartaoSemana({ it, largo = false }: { it: ItemAgenda; largo?: boolean }) {
  const cancelado = it.status === 'cancelado'
  return (
    <Link href={`/chamados?id=${it.id}`} title={[it.hora, it.cliente, it.problema, it.bairro].filter(Boolean).join(' · ')}
      className={`block min-w-0 rounded-2xl border-l-[3px] px-2.5 py-2 [--mix:10%] transition-[box-shadow,filter] hover:shadow-[0_6px_16px_-8px_rgba(0,0,0,.3)] hover:brightness-[.98] dark:[--mix:20%] dark:hover:brightness-110 ${cancelado ? 'opacity-55' : ''}`}
      style={{ '--c': `var(--st-${it.status})`, borderLeftColor: 'var(--c)', background: 'color-mix(in srgb, var(--c) var(--mix), var(--surface))' } as CSSProperties}>
      <span className="flex items-center gap-1.5">
        <span className={`num text-[12px] font-semibold ${it.hora ? '' : 'text-faint'}`}>{it.hora ?? 's/ hora'}</span>
        {largo && <span className="truncate text-[11.5px] text-soft">· {it.bairro}</span>}
        {it.marca && <TagMarca m={it.marca} className="ml-auto" />}
      </span>
      <span className={`mt-0.5 block truncate text-[13px] font-semibold leading-snug ${cancelado ? 'line-through decoration-1' : ''}`}>{it.cliente}</span>
      <span className={`flex items-center gap-1 truncate text-[11.5px] ${it.tecnico ? 'text-soft' : 'font-medium text-warning'}`}>
        <Wrench size={10.5} className="shrink-0" aria-hidden /><span className="truncate">{it.tecnico ?? 'Sem técnico'}</span>
      </span>
    </Link>
  )
}
