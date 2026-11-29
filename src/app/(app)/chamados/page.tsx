import Link from 'next/link'
import { carregarApp } from '@/lib/app-dados'
import { listarChamados } from '@/lib/db/chamados'
import { periodo, type Atalho } from '@/lib/domain/periodo'
import { STATUS } from '@/lib/domain/status'
import { formataTelefone } from '@/lib/domain/telefone'
import { dataHoraCurta } from '@/lib/domain/formato'
import { TURNO_LABEL } from '@/lib/domain/turno'
import { StatusBadge, btnPrimario, inputCls } from '@/components/ui'
import type { StatusChamado } from '@/lib/types'

const PERIODOS: { v: Atalho | 'tudo'; l: string }[] = [
  { v: 'hoje', l: 'Hoje' }, { v: 'ontem', l: 'Ontem' }, { v: 'semana', l: 'Semana' },
  { v: 'mes', l: 'Mês' }, { v: 'mes_passado', l: 'Mês passado' }, { v: 'tudo', l: 'Tudo' },
]

export default async function ChamadosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const { sb, cad, contexto, praca, marca } = await carregarApp()
  if (!contexto) return <p>Nenhuma praça cadastrada.</p>

  const per = (PERIODOS.some((p) => p.v === sp.p) ? sp.p : 'hoje') as Atalho | 'tudo'
  const intervalo = per === 'tudo' ? null : periodo(per)
  const status = STATUS.some((s) => s.valor === sp.s) ? (sp.s as StatusChamado) : null
  const chamados = await listarChamados(sb, {
    contexto,
    de: intervalo?.inicio,
    ate: intervalo?.fim,
    status: status ? [status] : undefined,
    busca: sp.q,
    limite: 300,
  })
  const tecnico = (id: string | null) => cad.tecnicos.find((t) => t.id === id)?.nome
  const regiao = (id: string | null) => cad.regioes.find((r) => r.id === id)?.nome
  const contagem = STATUS.map((s) => ({ ...s, n: chamados.filter((c) => c.status === s.valor).length }))
  const link = (mudar: Record<string, string | null>) => {
    const p = new URLSearchParams()
    const base = { p: per, s: status, q: sp.q ?? null, ...mudar }
    for (const [k, v] of Object.entries(base)) if (v) p.set(k, v)
    return `/chamados?${p.toString()}`
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-bold">Chamados</h1>
          <p className="text-sm text-[var(--foreground-soft)]">{praca?.nome} · {marca?.nome}</p>
        </div>
        <Link href="/chamados/novo" className={`${btnPrimario} ml-auto`} data-testid="novo-chamado">
          + Novo chamado
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-sm">
          {PERIODOS.map((p) => (
            <Link key={p.v} href={link({ p: p.v })}
              className={`rounded-md px-3 py-1 ${per === p.v ? 'bg-[var(--sidebar-bg)] text-white' : 'text-[var(--foreground-soft)]'}`}>
              {p.l}
            </Link>
          ))}
        </div>
        <form action="/chamados" className="ml-auto w-full sm:w-72">
          <input type="hidden" name="p" value={per} />
          {status && <input type="hidden" name="s" value={status} />}
          <input name="q" defaultValue={sp.q} placeholder="Buscar nome, telefone, nº, bairro…" className={inputCls} />
        </form>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link href={link({ s: null })} className={`rounded-full border px-3 py-1 ${!status ? 'border-[var(--foreground)] font-semibold' : 'border-[var(--border)]'}`}>
          Todos <b>{chamados.length}</b>
        </Link>
        {contagem.map((s) => (
          <Link key={s.valor} href={link({ s: s.valor })}
            className={`rounded-full border px-3 py-1 ${status === s.valor ? 'border-[var(--foreground)] font-semibold' : 'border-[var(--border)]'}`}>
            {s.label} <b>{status && status !== s.valor ? '' : s.n}</b>
          </Link>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-[var(--foreground-soft)]">
            <tr className="border-b border-[var(--border)]">
              <th className="px-3 py-2">Nº</th><th className="px-3 py-2">Contato</th><th className="px-3 py-2">Cliente</th>
              <th className="px-3 py-2">Problema</th><th className="px-3 py-2">Local</th><th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Agenda / técnico</th><th className="px-3 py-2">Atendente</th>
            </tr>
          </thead>
          <tbody>
            {chamados.map((c) => (
              <tr key={c.id} className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--background)]">
                <td className="px-3 py-2 font-mono text-xs"><Link href={`/chamados/${c.id}`} className="hover:underline">{c.numero}</Link></td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {dataHoraCurta(c.data_contato, c.hora_contato)}
                  <div className="text-xs text-[var(--foreground-soft)]">{c.canal === 'whatsapp' ? 'WhatsApp' : 'Ligação'} · {TURNO_LABEL[c.turno]}</div>
                </td>
                <td className="px-3 py-2">
                  <Link href={`/chamados/${c.id}`} className="font-medium hover:underline">{c.nome_contato || '—'}</Link>
                  <div className="text-xs text-[var(--foreground-soft)]">{formataTelefone(c.telefone)}</div>
                </td>
                <td className="px-3 py-2">{c.problema}</td>
                <td className="px-3 py-2">{c.bairro || c.cidade}{regiao(c.regiao_id) && <div className="text-xs text-[var(--foreground-soft)]">{regiao(c.regiao_id)}</div>}</td>
                <td className="px-3 py-2"><StatusBadge status={c.status} /></td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {dataHoraCurta(c.agendado_data, c.agendado_hora)}
                  <div className="text-xs text-[var(--foreground-soft)]">{tecnico(c.tecnico_id)}</div>
                </td>
                <td className="px-3 py-2 text-xs">{c.atendente_nome}</td>
              </tr>
            ))}
            {!chamados.length && (
              <tr><td colSpan={8} className="px-3 py-10 text-center text-[var(--foreground-soft)]">Nenhum chamado neste período.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
