import Link from 'next/link'
import { carregarApp } from '@/lib/app-dados'
import { agenda } from '@/lib/db/chamados'
import { hojeSP } from '@/lib/domain/periodo'
import { dataBR } from '@/lib/domain/romaneio'
import { diaIso } from '@/lib/domain/turno'
import { Card, StatusBadge } from '@/components/ui'

const DIAS = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

function soma(d: string, n: number) {
  const [y, m, dd] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10)
}

export default async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const { sb, cad, contexto, praca, marca } = await carregarApp()
  if (!contexto) return null
  const inicio = /^\d{4}-\d{2}-\d{2}$/.test(sp.de ?? '') ? sp.de! : hojeSP()
  const fim = soma(inicio, 6)
  const itens = await agenda(sb, contexto, inicio, fim)
  const dias = Array.from({ length: 7 }, (_, i) => soma(inicio, i))
  const tecnico = (id: string | null) => cad.tecnicos.find((t) => t.id === id)?.nome ?? 'sem técnico'

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-bold">Agenda</h1>
          <p className="text-sm text-[var(--foreground-soft)]">{praca?.nome} · {marca?.nome}</p>
        </div>
        <div className="ml-auto flex gap-2 text-sm">
          <Link className="rounded-md border border-[var(--border)] px-3 py-1" href={`/agenda?de=${soma(inicio, -7)}`}>← semana</Link>
          <Link className="rounded-md border border-[var(--border)] px-3 py-1" href="/agenda">hoje</Link>
          <Link className="rounded-md border border-[var(--border)] px-3 py-1" href={`/agenda?de=${soma(inicio, 7)}`}>semana →</Link>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {dias.map((d) => {
          const doDia = itens.filter((c) => c.agendado_data === d)
          return (
            <Card key={d} titulo={`${DIAS[diaIso(d)]} ${dataBR(d).slice(0, 5)}`} acao={<span className="text-xs text-[var(--foreground-soft)]">{doDia.length}</span>}>
              <ul className="flex flex-col gap-2 text-sm">
                {doDia.map((c) => (
                  <li key={c.id}>
                    <Link href={`/chamados/${c.id}`} className="block rounded-lg border border-[var(--border)] p-2 hover:border-[var(--foreground-soft)]">
                      <div className="flex items-center justify-between gap-2">
                        <b>{c.agendado_hora?.slice(0, 5) ?? '—'}</b> <StatusBadge status={c.status} />
                      </div>
                      <div>{c.nome_contato}</div>
                      <div className="text-xs text-[var(--foreground-soft)]">{c.bairro || c.cidade} · {c.problema} · {tecnico(c.tecnico_id)}</div>
                    </Link>
                  </li>
                ))}
                {!doDia.length && <li className="text-xs text-[var(--foreground-soft)]">Nada agendado</li>}
              </ul>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
