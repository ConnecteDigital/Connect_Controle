import type { CSSProperties } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { Kpi, Segmentado, segItem } from '@/components/ui'
import { LegendaStatus, TagMarca, TecnicosHoje } from '@/components/TecnicosHoje'
import { STATUS_LABEL } from '@/lib/domain/status'
import type { DadosInicio, Escopo, ProximoAgendamento } from './montar'

const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const dinheiro = (v: number) => reais.format(v)

const ESCOPOS: { v: Escopo; l: string }[] = [
  { v: 'marca', l: 'Esta marca' },
  { v: 'praca', l: 'Praça toda' },
  { v: 'rede', l: 'Rede' },
]

/** Tela Início: resultado do dia (cabeçalho grande + KPIs + técnicos hoje + próximos). */
export function TelaInicio({ d, base = '/inicio' }: { d: DadosInicio; base?: string }) {
  const k = d.kpis
  const delta = k.contatosDelta
  return (
    <div className="flex flex-col gap-3.5 pt-1.5">
      {/* ------------------------------------------------ saudação */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="font-display text-[30px] font-bold leading-[1.04] tracking-[-0.04em] sm:text-[40px]">
            {d.saudacao}
            <br />
            <span className="text-faint">{d.resumo}</span>
          </h1>
          <p className="mt-1.5 text-[13.5px] text-soft">{d.linhaContexto.join(' · ')}</p>
        </div>
        {d.rotuloMarca !== null && (
          <Segmentado className="shrink-0 bg-surface shadow-sombra">
            {ESCOPOS.map((e) => (
              <Link key={e.v} href={`${base}?ver=${e.v}`} scroll={false} aria-current={d.escopo === e.v ? 'page' : undefined}
                title={e.v === 'marca' ? `Só ${d.rotuloMarca}` : undefined}
                className={`${segItem(d.escopo === e.v)} ${d.escopo === e.v ? '!bg-ink !text-on-ink' : ''}`}>
                {e.l}
              </Link>
            ))}
          </Segmentado>
        )}
      </div>

      {/* ------------------------------------------------ KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-5">
        <Kpi label="Contatos hoje" valor={k.contatos}
          detalhe={`${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${Math.abs(delta)} vs. ${k.diaSemanaPassada}`} tomDetalhe={delta > 0 ? 'positivo' : 'neutro'} />
        <Kpi label="Agendados" valor={k.agendados}
          detalhe={k.agendados === 0 ? 'nenhum pendente' : k.semTecnico ? `${k.semTecnico} sem técnico` : 'todos com técnico'} />
        <Kpi label="Em campo" valor={k.emCampo} detalhe={k.emCampoDetalhe} />
        <Kpi label="Executados" valor={k.executados} detalhe={k.conversao === null ? 'sem contatos hoje' : `conversão ${k.conversao}%`}
          tomDetalhe={k.conversao ? 'positivo' : 'neutro'} />
        <Kpi label="Faturado hoje" valor={dinheiro(k.faturado)} detalhe={k.ticket === null ? 'nenhuma OS hoje' : `ticket ${dinheiro(k.ticket)}`}
          destaque className="col-span-2 lg:col-span-1" />
      </div>

      {/* ------------------------------------------------ técnicos hoje + próximos */}
      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="min-w-0 rounded-[26px] bg-surface p-5 shadow-sombra sm:px-6">
          <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 font-display text-[16px] font-semibold tracking-[-0.01em]">
              Técnicos hoje
              <span className="font-sans text-[12.5px] font-normal text-faint">
                {d.linha} · {d.faixas.length} {d.faixas.length === 1 ? 'técnico' : 'técnicos'} · {d.visitasHoje} {d.visitasHoje === 1 ? 'visita' : 'visitas'}
              </span>
            </h2>
            <LegendaStatus className="hidden sm:flex" />
          </header>
          <TecnicosHoje faixas={d.faixas} visitas={d.blocos} agora={d.agora} mostrarVazias={d.escopo !== 'rede'} />
          <Link href="/agenda" className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-soft transition-colors hover:text-fg">
            Abrir agenda <ChevronRight size={14} />
          </Link>
        </section>

        <section className="min-w-0 rounded-[26px] bg-surface p-5 shadow-sombra sm:px-6">
          <h2 className="mb-1.5 flex items-baseline gap-2.5 font-display text-[16px] font-semibold tracking-[-0.01em]">
            Próximos agendamentos <span className="font-sans text-[12.5px] font-normal text-faint">hoje e amanhã</span>
          </h2>
          {d.proximos.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-faint">Nada marcado para hoje nem amanhã.</p>
          ) : (
            <ul>
              {d.proximos.map((p, i) => (
                <li key={p.id}>
                  {p.quando === 'amanha' && d.proximos[i - 1]?.quando !== 'amanha' && (
                    <p className="pb-1 pt-3 font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">Amanhã</p>
                  )}
                  <LinhaProximo p={p} primeira={i === 0 || (p.quando === 'amanha' && d.proximos[i - 1]?.quando !== 'amanha')} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

function LinhaProximo({ p, primeira }: { p: ProximoAgendamento; primeira: boolean }) {
  const semTec = !p.tecnico
  return (
    <Link href={`/chamados?id=${p.id}`} title={STATUS_LABEL[p.status]}
      className={`-mx-2 grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-2xl px-2 py-2.5 transition-colors hover:bg-hover ${primeira ? '' : 'border-t border-line'}`}>
      <span className="flex flex-col">
        <span className={`num font-display text-[15px] font-semibold ${p.atrasado ? 'text-warning' : ''}`}>{p.hora ?? '--:--'}</span>
        {p.atrasado && <span className="text-[10.5px] font-medium text-warning">atrasado</span>}
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 truncate font-semibold">
          <span className="truncate">{p.cliente}</span>
          {p.marca && <TagMarca m={p.marca} />}
        </span>
        {p.detalhe && <span className="block truncate text-[12px] text-soft">{p.detalhe}</span>}
      </span>
      <span className="pill max-w-[120px]" style={{ '--st': semTec ? 'var(--warning)' : `var(--st-${p.status})` } as CSSProperties}>
        <span className="truncate">{p.tecnico ?? 'Sem técnico'}</span>
      </span>
    </Link>
  )
}
