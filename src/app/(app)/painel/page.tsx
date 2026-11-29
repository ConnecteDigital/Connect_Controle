import Link from 'next/link'
import { carregarApp } from '@/lib/app-dados'
import { agrupaPorPraca, ranking, resumoPracas, totalGeral } from '@/lib/db/painel'
import { periodo, type Atalho } from '@/lib/domain/periodo'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { Card } from '@/components/ui'
import type { DimensaoRanking } from '@/lib/types'

const PERIODOS: { v: Atalho; l: string }[] = [
  { v: 'hoje', l: 'Hoje' }, { v: 'ontem', l: 'Ontem' }, { v: 'semana', l: 'Semana' }, { v: 'mes', l: 'Mês' }, { v: 'mes_passado', l: 'Mês passado' },
]

/**
 * Painel: gestor vê um card por praça (com SOS e Rápido dentro);
 * atendente vê só a praça e a marca em que está trabalhando.
 */
export default async function PainelPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const { sb, sessao, contexto, praca, marca } = await carregarApp()
  const per = PERIODOS.find((p) => p.v === sp.p)?.v ?? 'hoje'
  const intervalo = periodo(per)
  // atendente: só a praça E a marca em que está trabalhando; gestor: a rede toda
  const filtro = {
    inicio: intervalo.inicio,
    fim: intervalo.fim,
    praca_id: sessao.gestor ? null : contexto?.praca_id ?? null,
    marca_id: sessao.gestor ? null : contexto?.marca_id ?? null,
  }

  const [linhas, rkAtendente, rkTecnico, rkPraca] = await Promise.all([
    resumoPracas(sb, filtro),
    ranking(sb, 'atendente', filtro),
    ranking(sb, 'tecnico', filtro),
    sessao.gestor ? ranking(sb, 'praca', filtro) : Promise.resolve([]),
  ])
  const pracas = agrupaPorPraca(linhas)
  const t = totalGeral(linhas)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Painel {sessao.gestor ? 'da rede' : `· ${praca?.nome ?? ''} · ${marca?.nome_curto ?? ''}`}</h1>
        <div className="ml-auto flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-sm">
          {PERIODOS.map((p) => (
            <Link key={p.v} href={`/painel?p=${p.v}`} className={`rounded-md px-3 py-1 ${per === p.v ? 'bg-[var(--sidebar-bg)] text-white' : 'text-[var(--foreground-soft)]'}`}>{p.l}</Link>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ['Chamados', t.chamados], ['Agendados', t.agendados], ['Executados', t.executados],
          ['Faturado', formataDinheiro(t.faturado)], ['Ticket médio', formataDinheiro(t.ticket_medio)], ['Conversão', `${t.taxa_conversao}%`],
        ].map(([l, v]) => (
          <Card key={l as string}><div className="text-xs text-[var(--foreground-soft)]">{l}</div><div className="text-xl font-bold">{v}</div></Card>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="cards-pracas">
        {pracas.map((p) => (
          <Card key={p.praca_id} titulo={p.praca} acao={<span className="text-sm font-bold">{formataDinheiro(p.faturado)}</span>}>
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              {[['Chamados', p.chamados], ['Agendados', p.agendados], ['Executados', p.executados], ['Cancelados', p.cancelados]].map(([l, v]) => (
                <div key={l as string} className="rounded-lg bg-[var(--background)] p-2"><div className="text-lg font-bold">{v}</div>{l}</div>
              ))}
            </div>
            <div className="mt-2 text-xs text-[var(--foreground-soft)]">
              Ticket {formataDinheiro(p.ticket_medio)} · conversão {p.taxa_conversao}%
              {p.receita_terceirizado > 0 && ` · terceirizado ${formataDinheiro(p.receita_terceirizado)}`}
            </div>
            <table className="mt-2 w-full text-xs">
              <tbody>
                {p.marcas.map((m) => (
                  <tr key={m.marca_id} className="border-t border-[var(--border)]">
                    <td className="py-1 font-semibold">{m.marca}</td>
                    <td>{m.chamados} ch.</td><td>{m.executados} exec.</td>
                    <td className="text-right">{formataDinheiro(m.faturado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {([['Atendentes', rkAtendente, 'atendente'], ['Técnicos', rkTecnico, 'tecnico'], ...(sessao.gestor ? [['Praças', rkPraca, 'praca']] : [])] as [string, Awaited<ReturnType<typeof ranking>>, DimensaoRanking][]).map(([titulo, rk]) => (
          <Card key={titulo} titulo={`Ranking · ${titulo}`}>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-[var(--foreground-soft)]"><tr><th>#</th><th>Nome</th><th>Exec.</th><th className="text-right">Faturado</th></tr></thead>
              <tbody>
                {rk.slice(0, 10).map((r, i) => (
                  <tr key={r.chave} className="border-t border-[var(--border)]">
                    <td className="py-1">{i + 1}º</td><td>{r.nome ?? '—'}</td><td>{r.executados}/{r.chamados}</td>
                    <td className="text-right">{formataDinheiro(r.faturado)}</td>
                  </tr>
                ))}
                {!rk.length && <tr><td colSpan={4} className="py-3 text-center text-xs text-[var(--foreground-soft)]">Sem dados no período</td></tr>}
              </tbody>
            </table>
          </Card>
        ))}
      </div>
    </div>
  )
}
