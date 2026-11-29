import Link from 'next/link'
import type { CSSProperties } from 'react'
import { MessageCircle, Phone, Search } from 'lucide-react'
import { hojeSP, type Atalho } from '@/lib/domain/periodo'
import { STATUS } from '@/lib/domain/status'
import { formataTelefone } from '@/lib/domain/telefone'
import { diaIso, TURNO_LABEL } from '@/lib/domain/turno'
import { dataBR } from '@/lib/domain/romaneio'
import { Cabecalho, StatusPill, Vazio, inputCls } from '@/components/ui'
import { BotaoNovoChamado } from '@/components/chamado/BotaoNovoChamado'
import type { Chamado, Regiao, StatusChamado, Tecnico } from '@/lib/types'

export const PERIODOS: { v: Atalho | 'tudo'; l: string }[] = [
  { v: 'hoje', l: 'Hoje' }, { v: 'ontem', l: 'Ontem' }, { v: 'semana', l: 'Semana' },
  { v: 'mes', l: 'Mês' }, { v: 'mes_passado', l: 'Mês passado' }, { v: 'tudo', l: 'Tudo' },
]
const DIA = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

function rotuloDia(d: string, hoje: string): string {
  if (d === hoje) return 'Hoje'
  const [y, m, dd] = hoje.split('-').map(Number)
  const ontem = new Date(Date.UTC(y, m - 1, dd - 1)).toISOString().slice(0, 10)
  if (d === ontem) return 'Ontem'
  return `${DIA[diaIso(d)]} ${dataBR(d).slice(0, 5)}`
}

export interface ListaProps {
  todos: Chamado[]
  per: Atalho | 'tudo'
  periodoLabel: string | null
  status: StatusChamado | null
  q?: string
  pracaNome?: string
  marcaNome?: string
  tecnicos: Pick<Tecnico, 'id' | 'nome'>[]
  regioes: Pick<Regiao, 'id' | 'nome'>[]
  hoje?: string
}

/** Desenho da lista (sem buscar dados) — usado pela página e pela prévia. */
export function ListaChamados({ todos, per, periodoLabel, status, q, pracaNome, marcaNome, tecnicos, regioes, hoje = hojeSP() }: ListaProps) {
  const chamados = status ? todos.filter((c) => c.status === status) : todos
  const conta = (s: StatusChamado) => todos.filter((c) => c.status === s).length
  const tecnico = (id: string | null) => tecnicos.find((t) => t.id === id)?.nome
  const regiao = (id: string | null) => regioes.find((r) => r.id === id)?.nome
  const sp = { q }
  const intervalo = periodoLabel ? { label: periodoLabel } : null
  const praca = { nome: pracaNome }
  const marca = { nome: marcaNome }
  const link = (mudar: Record<string, string | null>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries({ p: per, s: status, q: sp.q ?? null, ...mudar })) if (v) p.set(k, v)
    return `/chamados?${p.toString()}`
  }

  // agrupa por dia do contato
  const grupos: { dia: string; itens: Chamado[] }[] = []
  for (const c of chamados) {
    const g = grupos[grupos.length - 1]
    if (g?.dia === c.data_contato) g.itens.push(c)
    else grupos.push({ dia: c.data_contato, itens: [c] })
  }

  return (
    <>
      <Cabecalho
        titulo="Chamados"
        sub={<span className="inline-flex items-center gap-1.5">{praca?.nome} · {marca?.nome}<span className="text-faint">· {todos.length} {intervalo ? intervalo.label.toLowerCase() : 'no total'}</span></span>}
        acoes={
          <>
            <form action="/chamados" className="relative w-full sm:w-72">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input type="hidden" name="p" value={per} />
              {status && <input type="hidden" name="s" value={status} />}
              <input name="q" defaultValue={sp.q} placeholder="Nome, telefone, nº ou bairro" className={`${inputCls} pl-9`} />
            </form>
            <BotaoNovoChamado />
          </>
        }
      />

      {/* período */}
      <div className="-mx-4 mb-3 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
          {PERIODOS.map((p) => (
            <Link key={p.v} href={link({ p: p.v })} prefetch
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] transition-colors ${per === p.v ? 'bg-ink font-semibold text-ink-fg' : 'text-soft hover:text-fg'}`}>
              {p.l}
            </Link>
          ))}
        </div>
      </div>

      {/* abas de status com contagem */}
      <div className="-mx-4 mb-4 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        <div className="flex gap-5">
          {[{ valor: null as StatusChamado | null, label: 'Todos', n: todos.length }, ...STATUS.map((s) => ({ valor: s.valor as StatusChamado | null, label: s.label, n: conta(s.valor) }))].map((t) => {
            const ativo = status === t.valor
            return (
              <Link key={t.label} href={link({ s: t.valor })}
                className={`-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 py-2 text-[13px] transition-colors ${ativo ? 'border-primary font-semibold text-fg' : 'border-transparent text-soft hover:text-fg'}`}>
                {t.valor && <span className="size-1.5 rounded-full" style={{ background: `var(--st-${t.valor})` }} />}
                {t.label}
                <span className={`num rounded-full px-1.5 text-[11.5px] ${ativo ? 'bg-primary-soft text-primary-ink' : 'bg-surface-2 text-faint'}`}>{t.n}</span>
              </Link>
            )
          })}
        </div>
      </div>

      {!chamados.length ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface">
          <Vazio titulo={sp.q ? `Nada encontrado para “${sp.q}”` : 'Nenhum chamado neste período'}>
            {sp.q ? 'Tente outro trecho do nome ou do telefone, ou mude o período para “Tudo”.' : <>Aperte <b>N</b> ou o botão <b>Novo chamado</b> quando o próximo contato chegar.</>}
          </Vazio>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          {/* cabeçalho das colunas (desktop) */}
          <div className="hidden grid-cols-[92px_minmax(0,1.5fr)_minmax(0,1.3fr)_118px_minmax(0,1fr)_minmax(0,0.8fr)] gap-4 border-b border-line px-4 py-2 text-[11.5px] font-medium text-faint lg:grid">
            <span>Nº</span><span>Cliente</span><span>Problema · local</span><span>Status</span><span>Agenda</span><span>Atendente</span>
          </div>
          {grupos.map((g) => (
            <div key={g.dia}>
              {(per !== 'hoje' && per !== 'ontem') && (
                <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-1.5 text-[12px] font-semibold text-soft">
                  {rotuloDia(g.dia, hoje)} <span className="num font-normal text-faint">{g.itens.length}</span>
                </div>
              )}
              {g.itens.map((c) => (
                <Link key={c.id} href={`/chamados/${c.id}`} prefetch={false}
                  className="group grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-b border-line px-4 py-3 last:border-0 transition-colors hover:bg-hover lg:grid-cols-[92px_minmax(0,1.5fr)_minmax(0,1.3fr)_118px_minmax(0,1fr)_minmax(0,0.8fr)] lg:items-center lg:gap-4 lg:py-2.5"
                  style={{ '--st': `var(--st-${c.status})` } as CSSProperties}>
                  <span className="order-3 font-mono text-[11.5px] text-faint lg:order-none">
                    {c.numero}
                    <span className="ml-2 inline-flex items-center gap-1 lg:ml-0 lg:mt-0.5 lg:flex" title={`${c.canal === 'whatsapp' ? 'WhatsApp' : 'Ligação'} · ${TURNO_LABEL[c.turno]}`}>
                      {c.canal === 'whatsapp' ? <MessageCircle size={11} /> : <Phone size={11} />}
                      <span className="num">{c.hora_contato.slice(0, 5)}</span>
                      {c.turno !== 'comercial' && <span className={`size-1.5 rounded-full ${c.turno === 'noite' ? 'bg-[var(--st-no_local)]' : 'bg-[var(--st-orcamento)]'}`} />}
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-semibold group-hover:text-primary-ink">{c.nome_contato || 'Sem nome'}</span>
                    <span className="num block truncate font-mono text-[11.5px] text-soft">{formataTelefone(c.telefone) || '—'}</span>
                  </span>
                  <span className="col-span-2 min-w-0 text-[13px] lg:col-span-1">
                    <span className="block truncate">{c.problema || <span className="text-faint">sem problema informado</span>}</span>
                    <span className="block truncate text-[12px] text-soft">{[c.bairro || c.cidade, regiao(c.regiao_id)].filter(Boolean).join(' · ') || '—'}</span>
                  </span>
                  <span className="row-start-1 col-start-2 justify-self-end lg:row-auto lg:col-auto lg:justify-self-start"><StatusPill status={c.status} /></span>
                  <span className="order-4 text-[12.5px] lg:order-none">
                    {c.agendado_data ? (
                      <>
                        <span className="num font-medium">{rotuloDia(c.agendado_data, hoje)}{c.agendado_hora ? ` ${c.agendado_hora.slice(0, 5)}` : ''}</span>
                        <span className="block truncate text-soft">{tecnico(c.tecnico_id) ?? 'técnico a definir'}</span>
                      </>
                    ) : <span className="text-faint">—</span>}
                  </span>
                  <span className="hidden truncate text-[12.5px] text-soft lg:block">{c.atendente_nome ?? '—'}</span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      )}
      {todos.length >= 1000 && <p className="mt-3 text-center text-[12px] text-faint">Mostrando os 1.000 mais recentes. Use a busca ou um período menor.</p>}
    </>
  )
}
