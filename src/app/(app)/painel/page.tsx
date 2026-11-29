import type { CSSProperties, ReactNode } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ChevronRight } from 'lucide-react'
import { carregarApp } from '@/lib/app-dados'
import { agrupaPorPraca, ranking, resumoPracas, totalGeral, type FiltroPainel } from '@/lib/db/painel'
import { hojeSP, periodo, type Atalho } from '@/lib/domain/periodo'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { dataBR } from '@/lib/domain/formato'
import { STATUS_LABEL } from '@/lib/domain/status'
import { Card, Cabecalho, Ponto, Vazio } from '@/components/ui'
import type { LinhaRanking, Marca, ResumoPraca, StatusChamado } from '@/lib/types'
import { GraficoFaturado, type PontoFaturado } from './GraficoFaturado'

export const metadata: Metadata = { title: 'Painel' }

const PERIODOS: { v: Atalho; l: string }[] = [
  { v: 'hoje', l: 'Hoje' }, { v: 'ontem', l: 'Ontem' }, { v: 'semana', l: 'Semana' }, { v: 'mes', l: 'Mês' }, { v: 'mes_passado', l: 'Mês passado' },
]

/** Ordem do funil na barra de distribuição (campo do resumo → status). */
const DISTRIBUICAO: [keyof ResumoPraca, StatusChamado][] = [
  ['em_chamado', 'chamado'], ['orcamentos', 'orcamento'], ['agendados', 'agendado'], ['no_local', 'no_local'],
  ['executados', 'executado'], ['terceirizados', 'terceirizado'], ['cancelados', 'cancelado'],
]

const semCentavos = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
/** Nos KPIs: acima de R$ 10 mil, sem centavos (cabe no card). */
const dinheiroKpi = (v: number) => (Math.abs(v) >= 10000 ? semCentavos.format(v).replace(/ /g, ' ') : formataDinheiro(v))
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

function somaDia(d: string, n: number) {
  const [y, m, dd] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10)
}

/**
 * Faturado por dia de execução (mesma base do resumo: OS de chamado não excluído).
 * Atendente: só a linha dela. RLS já limita à empresa. Falhou → sem gráfico.
 */
async function faturadoPorDia(sb: SupabaseClient, f: FiltroPainel): Promise<PontoFaturado[] | null> {
  const porDia = new Map<string, number>()
  const PAGINA = 1000
  for (let pagina = 0; pagina < 30; pagina++) {
    let q = sb
      .from('ordens_servico')
      .select('data_execucao,total, chamado:chamados!inner(praca_id,marca_id,excluido_em)')
      .gte('data_execucao', f.inicio)
      .lte('data_execucao', f.fim)
      .is('chamado.excluido_em', null)
    if (f.praca_id) q = q.eq('chamado.praca_id', f.praca_id)
    if (f.marca_id) q = q.eq('chamado.marca_id', f.marca_id)
    const { data, error } = await q.order('data_execucao').range(pagina * PAGINA, pagina * PAGINA + PAGINA - 1)
    if (error) return null
    for (const r of (data ?? []) as { data_execucao: string; total: number | string | null }[]) {
      const dia = r.data_execucao.slice(0, 10)
      porDia.set(dia, (porDia.get(dia) ?? 0) + Number(r.total ?? 0))
    }
    if (!data || data.length < PAGINA) break
  }
  const dias: PontoFaturado[] = []
  for (let d = f.inicio; d <= f.fim; d = somaDia(d, 1)) dias.push({ dia: d, total: Math.round((porDia.get(d) ?? 0) * 100) / 100 })
  return dias
}

/**
 * Painel: gestor vê a rede toda (um card por praça, SOS e Rápido dentro);
 * atendente vê só a praça E a marca em que está trabalhando.
 */
export default async function PainelPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sb, sessao, cad, contexto, praca, marca } = await carregarApp()
  const per = PERIODOS.find((p) => p.v === sp.p)?.v ?? 'hoje'
  const intervalo = periodo(per)
  // atendente: só a praça E a marca em que está trabalhando; gestor: a rede toda
  const filtro: FiltroPainel = {
    inicio: intervalo.inicio,
    fim: intervalo.fim,
    praca_id: sessao.gestor ? null : contexto?.praca_id ?? null,
    marca_id: sessao.gestor ? null : contexto?.marca_id ?? null,
  }
  const variosDias = intervalo.inicio !== intervalo.fim

  const [linhas, rkAtendente, rkTecnico, rkPraca, serie] = await Promise.all([
    resumoPracas(sb, filtro),
    ranking(sb, 'atendente', filtro),
    ranking(sb, 'tecnico', filtro),
    sessao.gestor ? ranking(sb, 'praca', filtro) : Promise.resolve([]),
    variosDias ? faturadoPorDia(sb, filtro) : Promise.resolve(null),
  ])
  const pracas = agrupaPorPraca(linhas)
  const t = totalGeral(linhas)
  const terceirizado = linhas.reduce((a, l) => a + l.receita_terceirizado, 0)
  const mostraTerceirizado = sessao.gestor && terceirizado > 0
  const marcaPorId = new Map(cad.marcas.map((m) => [m.id, m]))
  const ufPorPraca = new Map(cad.pracas.map((p) => [p.id, p.uf]))

  const datas = variosDias ? `${ddmm(intervalo.inicio)} – ${ddmm(intervalo.fim)}` : dataBR(intervalo.inicio)
  const sub = sessao.gestor ? (
    <>Toda a rede · {intervalo.label} <span className="num text-faint">· {datas}</span></>
  ) : (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      <Ponto cor={marca?.cor} />{praca?.nome} · {marca?.nome_curto ?? marca?.nome}
      <span className="num text-faint">· {intervalo.label} · {datas}</span>
    </span>
  )

  // hoje no meio do período: o gráfico só vai até hoje (dias futuros são zero por definição)
  const hoje = hojeSP()
  const serieAteHoje = serie?.filter((p) => p.dia <= hoje) ?? null
  const melhorDia = serieAteHoje?.reduce<PontoFaturado | null>((a, p) => (p.total > (a?.total ?? 0) ? p : a), null)

  const kpis: { label: string; valor: ReactNode; detalhe?: ReactNode; destaque?: boolean }[] = [
    { label: 'Chamados', valor: t.chamados, detalhe: `${t.cancelados} cancelados` },
    { label: 'Agendados', valor: t.agendados, detalhe: 'aguardando visita' },
    { label: 'Executados', valor: t.executados, detalhe: `${t.os_qtd} OS no período` },
    { label: 'Faturado', valor: dinheiroKpi(t.faturado), detalhe: t.a_receber > 0 ? `${dinheiroKpi(t.a_receber)} a receber` : 'tudo recebido', destaque: true },
    { label: 'Ticket médio', valor: formataDinheiro(t.ticket_medio), detalhe: 'por OS' },
    { label: 'Conversão', valor: `${String(t.taxa_conversao).replace('.', ',')}%`, detalhe: 'executados ÷ chamados' },
    ...(mostraTerceirizado ? [{ label: 'Terceirizado (nossa parte)', valor: dinheiroKpi(terceirizado), detalhe: 'repasse dos parceiros' }] : []),
  ]

  const rankings = [
    { titulo: 'Atendentes', linhas: rkAtendente },
    { titulo: 'Técnicos', linhas: rkTecnico },
    ...(sessao.gestor ? [{ titulo: 'Praças', linhas: rkPraca }] : []),
  ]

  return (
    <div>
      <Cabecalho titulo={sessao.gestor ? 'Painel da rede' : 'Painel'} sub={sub} acoes={<SeletorPeriodo atual={per} />} />
      <div className="flex flex-col gap-6">

      {/* ------------------------------------------------------------ KPIs */}
      <div className={`grid grid-cols-2 gap-3 ${mostraTerceirizado ? 'sm:grid-cols-4 xl:grid-cols-7' : 'sm:grid-cols-3 xl:grid-cols-6'}`}>
        {kpis.map((k, i) => (
          <Indicador key={k.label} {...k} className={mostraTerceirizado && i === kpis.length - 1 ? 'col-span-2 sm:col-span-1' : ''} />
        ))}
      </div>

      {/* ------------------------------------------------------------ gráfico */}
      {serieAteHoje && serieAteHoje.length > 1 && (
        <Card titulo="Faturado por dia" sub="Pela data de execução da OS"
          acao={melhorDia ? (
            <p className="text-right text-[12px] leading-tight text-soft">
              Melhor dia <span className="num">{ddmm(melhorDia.dia)}</span>
              <span className="num block text-[13px] font-semibold text-fg">{formataDinheiro(melhorDia.total)}</span>
            </p>
          ) : undefined}>
          <GraficoFaturado dados={serieAteHoje} />
        </Card>
      )}

      {/* ------------------------------------------------------------ praças + rankings */}
      {sessao.gestor ? (
        <>
          <section>
            <TituloSecao acao={<span className="num">{pracas.length} praças</span>}>Praças</TituloSecao>
            {pracas.length ? (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="cards-pracas">
                {pracas.map((p) => <CardPraca key={p.praca_id} p={p} uf={ufPorPraca.get(p.praca_id) ?? null} marcas={marcaPorId} />)}
              </div>
            ) : (
              <Card><Vazio titulo="Nenhuma praça ativa">Cadastre praças e sites para ver o painel.</Vazio></Card>
            )}
          </section>
          <section>
            <TituloSecao acao="top 10 · por faturado">Ranking</TituloSecao>
            <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
              {rankings.map((r) => <Ranking key={r.titulo} titulo={r.titulo} linhas={r.linhas} />)}
            </div>
          </section>
        </>
      ) : (
        <section>
          <TituloSecao acao="ranking: top 10 · por faturado">Sua linha</TituloSecao>
          <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3" data-testid="cards-pracas">
            {pracas.map((p) => <CardPraca key={p.praca_id} p={p} uf={ufPorPraca.get(p.praca_id) ?? null} marcas={marcaPorId} />)}
            {!pracas.length && <Card><Vazio titulo="Sem dados desta linha" /></Card>}
            {rankings.map((r) => <Ranking key={r.titulo} titulo={r.titulo} linhas={r.linhas} />)}
          </div>
        </section>
      )}
      </div>
    </div>
  )
}

/* ====================================================================== */

function SeletorPeriodo({ atual }: { atual: Atalho }) {
  return (
    <nav aria-label="Período" className="flex w-full overflow-x-auto rounded-lg border border-line bg-surface p-0.5 sm:w-auto">
      {PERIODOS.map((p) => (
        <Link key={p.v} href={`/painel?p=${p.v}`} aria-current={atual === p.v ? 'page' : undefined}
          className={`flex h-7 flex-1 items-center justify-center whitespace-nowrap rounded-md px-2.5 text-[12.5px] transition-colors sm:flex-none ${
            atual === p.v ? 'bg-primary-soft font-semibold text-primary-ink' : 'text-soft hover:bg-hover hover:text-fg'}`}>
          {p.l}
        </Link>
      ))}
    </nav>
  )
}

function TituloSecao({ children, acao }: { children: ReactNode; acao?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-baseline justify-between gap-3">
      <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-faint">{children}</h2>
      {acao && <span className="text-[12px] text-faint">{acao}</span>}
    </div>
  )
}

/** KPI (mesmo visual do <Kpi/>, mas o número não estoura em telas apertadas). */
function Indicador({ label, valor, detalhe, destaque, className = '' }: { label: string; valor: ReactNode; detalhe?: ReactNode; destaque?: boolean; className?: string }) {
  return (
    <div className={`min-w-0 rounded-xl border bg-surface px-4 py-3.5 ${destaque ? 'border-primary/40' : 'border-line'} ${className}`}>
      <p className="truncate text-[12px] text-soft">{label}</p>
      <p className="num mt-0.5 truncate text-[20px] font-bold leading-tight tracking-[-0.02em] 2xl:text-[22px]">{valor}</p>
      {detalhe && <p className="mt-0.5 truncate text-[11.5px] text-faint">{detalhe}</p>}
    </div>
  )
}

function CardPraca({ p, uf, marcas }: { p: ResumoPraca & { marcas: ResumoPraca[] }; uf: string | null; marcas: Map<string, Marca> }) {
  const segmentos = DISTRIBUICAO.map(([campo, st]) => ({ st, n: Number(p[campo]) })).filter((s) => s.n > 0)
  const funil: { label: string; n: number; st: StatusChamado }[] = [
    { label: 'Chamados', n: p.chamados, st: 'chamado' },
    { label: 'Agendados', n: p.agendados, st: 'agendado' },
    { label: 'Executados', n: p.executados, st: 'executado' },
  ]
  return (
    <section className="flex flex-col rounded-xl border border-line bg-surface p-4 sm:p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[14px] font-semibold tracking-[-0.005em]">{p.praca}</h3>
          <p className="text-[12px] text-faint">{uf ? `${uf} · ` : ''}{p.marcas.length === 1 ? p.marcas[0].marca : `${p.marcas.length} marcas`}</p>
        </div>
        <div className="text-right">
          <p className="num text-[19px] font-bold leading-tight tracking-[-0.02em]">{formataDinheiro(p.faturado)}</p>
          <p className="text-[11.5px] text-faint">faturado</p>
        </div>
      </header>

      {/* mini funil */}
      <div className="mt-4 flex items-end gap-1">
        {funil.map((f, i) => (
          <div key={f.label} className="flex min-w-0 flex-1 items-end gap-1">
            <div className="min-w-0 flex-1">
              <p className="num text-[17px] font-semibold leading-none">{f.n}</p>
              <p className="mt-1 truncate text-[11.5px] text-soft">{f.label}</p>
            </div>
            {i < funil.length - 1 && <ChevronRight size={13} className="mb-[18px] shrink-0 text-faint" aria-hidden />}
          </div>
        ))}
        <div className="ml-1 min-w-0 flex-1 border-l border-line pl-3">
          <p className={`num text-[17px] font-semibold leading-none ${p.cancelados ? 'text-negative' : ''}`}>{p.cancelados}</p>
          <p className="mt-1 truncate text-[11.5px] text-soft">Cancelados</p>
        </div>
      </div>

      {/* distribuição por status */}
      <div className="mt-3.5 flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-hover"
        role="img" aria-label={segmentos.map((s) => `${STATUS_LABEL[s.st]}: ${s.n}`).join(', ') || 'Sem chamados'}>
        {segmentos.map((s) => (
          <span key={s.st} title={`${STATUS_LABEL[s.st]}: ${s.n}`} className="h-full"
            style={{ width: `${(100 * s.n) / Math.max(p.chamados, 1)}%`, background: `var(--st-${s.st})` } as CSSProperties} />
        ))}
      </div>

      <p className="num mt-2.5 text-[12px] text-soft">
        Ticket <span className="font-medium text-fg">{formataDinheiro(p.ticket_medio)}</span>
        <span className="text-faint"> · </span>
        Conversão <span className="font-medium text-fg">{String(p.taxa_conversao).replace('.', ',')}%</span>
        {p.receita_terceirizado > 0 && (
          <><span className="text-faint"> · </span>Terc. <span className="font-medium text-fg">{formataDinheiro(p.receita_terceirizado)}</span></>
        )}
      </p>

      {p.marcas.length > 1 && (
        <div className="mt-3 border-t border-line">
          {p.marcas.map((m) => (
            <div key={m.marca_id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-t border-line py-1.5 text-[12.5px] first:border-0">
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <Ponto cor={marcas.get(m.marca_id)?.cor} /><span className="truncate">{m.marca}</span>
              </span>
              <span className="num text-soft">{m.executados}/{m.chamados} <span className="text-faint">exec.</span></span>
              <span className="num w-[92px] text-right font-medium">{formataDinheiro(m.faturado)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function Ranking({ titulo, linhas }: { titulo: string; linhas: LinhaRanking[] }) {
  const top = linhas.slice(0, 10)
  return (
    <Card titulo={titulo} padding={false} className="min-w-0 pb-1.5">
      {top.length ? (
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11.5px] text-faint">
              <th className="w-9 py-1.5 pl-4 font-medium sm:pl-5"><span className="sr-only">Posição</span></th>
              <th className="py-1.5 font-medium">Nome</th>
              <th className="py-1.5 pl-2 text-right font-medium" title="Executados / chamados">Exec.</th>
              <th className="py-1.5 pl-2 text-right font-medium">Conv.</th>
              <th className="py-1.5 pl-2 pr-4 text-right font-medium sm:pr-5">Faturado</th>
            </tr>
          </thead>
          <tbody>
            {top.map((r, i) => (
              <tr key={r.chave} className="border-t border-line align-top">
                <td className="py-2 pl-4 sm:pl-5"><Posicao n={i + 1} /></td>
                <td className="max-w-0 py-2">
                  <p className={`truncate ${i === 0 ? 'font-semibold' : 'font-medium'}`}>{r.nome ?? '—'}</p>
                </td>
                <td className="num whitespace-nowrap py-2 pl-2 text-right text-soft">{r.executados}<span className="text-faint">/{r.chamados}</span></td>
                <td className="num whitespace-nowrap py-2 pl-2 text-right text-soft">{Math.round(r.taxa_conversao)}%</td>
                <td className="num whitespace-nowrap py-2 pl-2 pr-4 text-right sm:pr-5">
                  <span className="font-semibold">{formataDinheiro(r.faturado)}</span>
                  <span className="block text-[11px] text-faint">tkt {formataDinheiro(r.ticket_medio)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="border-t border-line px-5 py-8 text-center text-[12.5px] text-soft">Sem dados no período</p>
      )}
    </Card>
  )
}

function Posicao({ n }: { n: number }) {
  if (n === 1) {
    return <span className="num grid size-[22px] place-items-center rounded-md bg-primary text-[11px] font-bold text-on-primary" aria-label="1º lugar">1º</span>
  }
  return <span className={`num grid size-[22px] place-items-center text-[11.5px] ${n <= 3 ? 'rounded-md border border-line font-semibold text-fg' : 'text-faint'}`}>{n}º</span>
}
