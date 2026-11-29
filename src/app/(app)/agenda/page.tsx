import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Wrench } from 'lucide-react'
import { carregarApp } from '@/lib/app-dados'
import { agenda } from '@/lib/db/chamados'
import { hojeSP } from '@/lib/domain/periodo'
import { diaIso } from '@/lib/domain/turno'
import { btn, Cabecalho, Ponto, StatusPill, Vazio } from '@/components/ui'
import type { Chamado } from '@/lib/types'

export const metadata: Metadata = { title: 'Agenda' }

const DIA_CURTO = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const DIA_LONGO = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

function soma(d: string, n: number) {
  const [y, m, dd] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10)
}
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

type Tecnico = (id: string | null) => string | null

/** Agenda da linha atual (praça × marca): 7 dias a partir de ?de= (padrão: hoje). */
export default async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sb, cad, contexto, praca, marca } = await carregarApp()
  if (!contexto) return <Vazio titulo="Nenhuma praça cadastrada" />

  const hoje = hojeSP()
  const de = typeof sp.de === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sp.de) ? sp.de : hoje
  const fim = soma(de, 6)
  const itens = await agenda(sb, contexto, de, fim)
  const dias = Array.from({ length: 7 }, (_, i) => soma(de, i))
  const porDia = new Map(dias.map((d) => [d, itens.filter((c) => c.agendado_data === d)]))
  const nomeTecnico: Tecnico = (id) => cad.tecnicos.find((t) => t.id === id)?.nome ?? null
  const ehEstaSemana = de === hoje

  // resumo por técnico (visitas na semana)
  const contagem = new Map<string, number>()
  for (const c of itens) contagem.set(c.tecnico_id ?? '', (contagem.get(c.tecnico_id ?? '') ?? 0) + 1)
  const porTecnico = [...contagem.entries()]
    .map(([id, n]) => ({ id, nome: id ? nomeTecnico(id) ?? 'Técnico removido' : 'Sem técnico', n }))
    .sort((a, b) => (a.id === '' ? 1 : b.id === '' ? -1 : b.n - a.n || a.nome.localeCompare(b.nome)))

  // celular/tablet: dias vazios seguidos viram uma linha só
  const blocos: ({ tipo: 'dia'; dia: string; itens: Chamado[] } | { tipo: 'livre'; dias: string[] })[] = []
  for (const d of dias) {
    const lista = porDia.get(d) ?? []
    const ultimo = blocos[blocos.length - 1]
    if (lista.length) blocos.push({ tipo: 'dia', dia: d, itens: lista })
    else if (ultimo?.tipo === 'livre') ultimo.dias.push(d)
    else blocos.push({ tipo: 'livre', dias: [d] })
  }

  return (
    <div>
      <Cabecalho
        titulo="Agenda"
        sub={
          <span className="inline-flex flex-wrap items-center gap-x-1.5">
            <Ponto cor={marca?.cor} />{praca?.nome} · {marca?.nome_curto ?? marca?.nome}
            <span className="num text-faint">· {ddmm(de)} – {ddmm(fim)}</span>
          </span>
        }
        acoes={
          <nav aria-label="Semana" className="flex items-center gap-1.5">
            <Link href={`/agenda?de=${soma(de, -7)}`} className={`${btn.secundario} w-9 px-0`} aria-label="Semana anterior" title="Semana anterior">
              <ChevronLeft size={16} />
            </Link>
            <Link href="/agenda" aria-current={ehEstaSemana ? 'page' : undefined}
              className={`${btn.secundario} ${ehEstaSemana ? 'border-primary/50 text-primary-ink' : ''}`}>
              Hoje
            </Link>
            <Link href={`/agenda?de=${soma(de, 7)}`} className={`${btn.secundario} w-9 px-0`} aria-label="Próxima semana" title="Próxima semana">
              <ChevronRight size={16} />
            </Link>
          </nav>
        }
      />

      <div className="flex flex-col gap-4">
        {/* ------------------------------------------------ resumo por técnico */}
        <section className="flex flex-col gap-2 rounded-xl border border-line bg-surface px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
          <p className="shrink-0 text-[12px] text-soft">
            <span className="num text-[15px] font-bold text-fg">{itens.length}</span> {itens.length === 1 ? 'visita' : 'visitas'} na semana
          </p>
          {porTecnico.length > 0 && (
            <ul className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-0.5 sm:flex-wrap sm:border-l sm:border-line sm:pl-4">
              {porTecnico.map((t) => (
                <li key={t.id || 'sem'}
                  className={`flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] ${t.id ? 'border-line bg-surface-2' : 'border-dashed border-line-strong text-soft'}`}>
                  <Wrench size={12} className="text-faint" aria-hidden />
                  <span className="max-w-[160px] truncate">{t.nome}</span>
                  <span className="num font-semibold">{t.n}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ------------------------------------------------ desktop: 7 colunas */}
        <div className="hidden gap-2 lg:grid lg:grid-cols-7">
          {dias.map((d) => {
            const lista = porDia.get(d) ?? []
            const ehHoje = d === hoje
            const passou = d < hoje
            return (
              <section key={d} aria-label={`${DIA_LONGO[diaIso(d)]} ${ddmm(d)}`}
                className={`flex min-w-0 flex-col rounded-xl border bg-surface-2 ${ehHoje ? 'border-primary/60 ring-[3px] ring-primary/10' : 'border-line'}`}>
                <header className="flex items-baseline justify-between gap-1 px-2.5 pb-2 pt-2.5">
                  <div className="min-w-0">
                    <p className={`text-[11px] font-semibold uppercase tracking-[0.06em] ${ehHoje ? 'text-primary-ink' : passou ? 'text-faint' : 'text-soft'}`}>
                      {ehHoje ? 'Hoje' : DIA_CURTO[diaIso(d)]}
                    </p>
                    <p className={`num text-[15px] font-bold leading-tight ${passou ? 'text-soft' : ''}`}>
                      {ehHoje && <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-soft">{DIA_CURTO[diaIso(d)]}</span>}
                      {ddmm(d)}
                    </p>
                  </div>
                  {lista.length > 0 && <span className="num text-[12px] font-semibold text-soft">{lista.length}</span>}
                </header>
                <ul className="flex flex-1 flex-col gap-1.5 px-1.5 pb-1.5">
                  {lista.map((c) => <li key={c.id}><ItemAgenda c={c} nomeTecnico={nomeTecnico} /></li>)}
                  {!lista.length && <li className="grid flex-1 place-items-center py-8 text-[12px] text-faint">Livre</li>}
                </ul>
              </section>
            )
          })}
        </div>

        {/* ------------------------------------------------ celular / tablet: dias empilhados */}
        <div className="flex flex-col gap-2 lg:hidden">
          {blocos.map((b) => {
            if (b.tipo === 'livre') {
              const ini = b.dias[0]
              const ult = b.dias[b.dias.length - 1]
              return (
                <p key={ini} className="flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2 text-[12.5px] text-faint">
                  <span className="num">
                    {DIA_CURTO[diaIso(ini)]} {ddmm(ini)}{b.dias.length > 1 && <> – {DIA_CURTO[diaIso(ult)]} {ddmm(ult)}</>}
                  </span>
                  <span className="ml-auto">{b.dias.includes(hoje) ? 'Hoje livre' : 'Livre'}</span>
                </p>
              )
            }
            const ehHoje = b.dia === hoje
            return (
              <section key={b.dia} className={`rounded-xl border bg-surface-2 ${ehHoje ? 'border-primary/60' : 'border-line'}`}>
                <header className="flex items-baseline gap-2 px-3 pb-2 pt-2.5">
                  <h2 className="text-[13.5px] font-semibold">
                    {DIA_LONGO[diaIso(b.dia)]} <span className="num text-soft">{ddmm(b.dia)}</span>
                  </h2>
                  {ehHoje && <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-primary-ink">Hoje</span>}
                  <span className="num ml-auto text-[12px] font-semibold text-soft">{b.itens.length}</span>
                </header>
                <ul className="grid gap-1.5 px-1.5 pb-1.5 sm:grid-cols-2">
                  {b.itens.map((c) => <li key={c.id} className="min-w-0"><ItemAgenda c={c} nomeTecnico={nomeTecnico} /></li>)}
                </ul>
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function ItemAgenda({ c, nomeTecnico }: { c: Chamado; nomeTecnico: Tecnico }) {
  const tecnico = nomeTecnico(c.tecnico_id)
  const local = c.bairro || c.cidade
  return (
    <Link href={`/chamados/${c.id}`}
      className="block min-w-0 rounded-lg border border-line bg-surface px-2.5 py-2 transition-colors hover:border-line-strong hover:bg-hover">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className={`num font-mono text-[13px] font-bold ${c.agendado_hora ? '' : 'text-faint'}`}>{c.agendado_hora?.slice(0, 5) ?? 's/ hora'}</span>
        <StatusPill status={c.status} />
      </div>
      <p className="mt-1 truncate text-[13px] font-medium">{c.nome_contato || 'Sem nome'}</p>
      {(local || c.problema) && (
        <p className="truncate text-[12px] text-soft">{[local, c.problema].filter(Boolean).join(' · ')}</p>
      )}
      <p className={`mt-1 flex items-center gap-1 truncate text-[11.5px] ${tecnico ? 'text-soft' : 'text-faint'}`}>
        <Wrench size={11} className="shrink-0" aria-hidden /><span className="truncate">{tecnico ?? 'sem técnico'}</span>
      </p>
    </Link>
  )
}
