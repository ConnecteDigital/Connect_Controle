'use client'

import { useCallback, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'motion/react'
import { CarFront, Check, HandCoins } from 'lucide-react'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { Iniciais, Kpi, Vazio, btn, chipFiltro, inputCls } from '@/components/ui'
import {
  AreaPeek, FolhaLista, Info, InfoGrade, LinhaTempo, PeekCabecalho, PeekCorpo, PeekSecao, linhaLista, selecionarNaUrl,
} from '@/components/peek'
import { useToast } from '@/components/Toast'
import { pagarComissoes } from '@/app/actions/financeiro'
import { rotuloPeriodo, type ComissaoTecnico, type OsComissao, type PagamentoComissao } from '@/lib/db/financeiro'
import type { TermoMulta } from '@/lib/db/multas'
import {
  BarraFiltros, Pilula, TopoTela, ddmm, dinheiroCurto, dinheiroKpi, rotuloDia, type FiltroTela, type PracaOpcao,
} from '@/app/(app)/financeiro/comum'

type Aba = 'pendentes' | 'todos' | 'quitados'

export interface TelaComissoesProps {
  base: string
  filtro: FiltroTela
  hoje: string
  pracas: PracaOpcao[]
  comissoes: ComissaoTecnico[]
  osPendentes: OsComissao[]
  pagamentos: PagamentoComissao[]
  /** termos de multa assinados e ainda não descontados (de qualquer período) */
  multas?: TermoMulta[]
  podeEditar: boolean
  selecionadoInicial?: string | null
}

const pct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

export function TelaComissoes(p: TelaComissoesProps) {
  const { base, filtro, hoje, pracas, comissoes, osPendentes, pagamentos, podeEditar } = p
  const multas = p.multas ?? []
  const multaDe = (id: string) => multas.filter((t) => t.tecnico_id === id).reduce((s, t) => s + t.total, 0)
  const [sel, setSel] = useState<string | null>(p.selecionadoInicial ?? null)
  const [aba, setAba] = useState<Aba>('pendentes')

  const pracaNome = filtro.praca_id ? pracas.find((x) => x.id === filtro.praca_id)?.nome ?? 'Praça' : 'Rede toda'
  const quando = rotuloPeriodo(filtro.inicio, filtro.fim, hoje)
  const aPagar = comissoes.reduce((s, c) => s + c.a_pagar, 0)
  const comPendencia = comissoes.filter((c) => c.a_pagar > 0)
  const pagosPeriodo = pagamentos.filter((x) => x.pago_em >= filtro.inicio && x.pago_em <= filtro.fim)
  const pagoPeriodo = pagosPeriodo.reduce((s, x) => s + x.valor, 0)
  const osAPagar = osPendentes.length

  const conta: Record<Aba, number> = { pendentes: comPendencia.length, todos: comissoes.length, quitados: comissoes.length - comPendencia.length }
  const lista = aba === 'pendentes' ? comPendencia : aba === 'quitados' ? comissoes.filter((c) => c.a_pagar <= 0) : comissoes
  const atual = comissoes.find((c) => c.tecnico_id === sel) ?? null

  const abrir = useCallback((id: string | null) => { setSel(id); selecionarNaUrl(id) }, [])
  const fechar = useCallback(() => abrir(null), [abrir])
  const nomeTec = useMemo(() => new Map(comissoes.map((c) => [c.tecnico_id, c.tecnico])), [comissoes])

  return (
    <>
      <TopoTela
        titulo="Comissões."
        frase={aPagar > 0 ? <>{dinheiroCurto(aPagar)} a pagar para {comPendencia.length} {comPendencia.length === 1 ? 'técnico' : 'técnicos'}.</> : <>Tudo pago {quando}.</>}
        sub={<>{pracaNome} · OS executadas {quando} · comissão calculada sobre o total da OS</>}
      />
      <BarraFiltros base={base} filtro={filtro} pracas={pracas} />

      <div className="mb-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
        <Kpi label="A pagar" valor={dinheiroKpi(aPagar)} destaque detalhe={`${osAPagar} ${osAPagar === 1 ? 'OS pendente' : 'OS pendentes'}`} className="col-span-2 sm:col-span-1" />
        <Kpi label="Pago no período" valor={dinheiroKpi(pagoPeriodo)} tomDetalhe="positivo"
          detalhe={pagosPeriodo.length ? `${pagosPeriodo.length} ${pagosPeriodo.length === 1 ? 'pagamento' : 'pagamentos'}` : 'nenhum pagamento'} />
        <Kpi label="Técnicos com pendência" valor={comPendencia.length} detalhe={`de ${comissoes.length} com OS no período`} />
      </div>

      <AreaPeek aberto={!!atual} aoFechar={fechar}
        lista={
          <FolhaLista titulo="Por técnico" sub={<>{pracaNome} · {quando}</>}
            filtros={(['pendentes', 'todos', 'quitados'] as Aba[]).map((a) => (
              <button key={a} type="button" onClick={() => setAba(a)} className={chipFiltro(aba === a)}>
                {{ pendentes: 'Com pendência', todos: 'Todos', quitados: 'Quitados' }[a]}
                <span className={`num ${aba === a ? 'opacity-60' : 'text-faint'}`}>{conta[a]}</span>
              </button>
            ))}>
            {!lista.length ? (
              <Vazio titulo={aba === 'pendentes' ? 'Nenhuma comissão pendente' : 'Nenhum técnico aqui'}>
                {aba === 'pendentes' ? `Todas as comissões das OS ${quando} já foram pagas.` : 'Nenhuma OS com técnico no período.'}
              </Vazio>
            ) : lista.map((c) => (
              <LinhaTecnico key={c.tecnico_id} c={c} multa={multaDe(c.tecnico_id)} sel={sel === c.tecnico_id} compacto={!!atual} aoClicar={() => abrir(sel === c.tecnico_id ? null : c.tecnico_id)} />
            ))}
          </FolhaLista>
        }
        peek={atual && (
          <PainelTecnico key={`${atual.tecnico_id}-${atual.a_pagar}`} c={atual} hoje={hoje} podeEditar={podeEditar} aoFechar={fechar}
            os={osPendentes.filter((o) => o.tecnico_id === atual.tecnico_id)}
            multas={multas.filter((t) => t.tecnico_id === atual.tecnico_id)}
            pagamentos={pagamentos.filter((x) => x.tecnico_id === atual.tecnico_id)} />
        )}
      />

      <Historico pagamentos={pagamentos.slice(0, 12)} nomeTec={nomeTec} hoje={hoje} aoAbrir={abrir} />
    </>
  )
}

/* ------------------------------------------------------------------ linha */

function LinhaTecnico({ c, multa, sel, compacto, aoClicar }: { c: ComissaoTecnico; multa: number; sel: boolean; compacto: boolean; aoClicar: () => void }) {
  const quitado = c.a_pagar <= 0
  return (
    <div role="button" tabIndex={0} onClick={aoClicar} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aoClicar() } }}
      className={`${linhaLista(sel)} grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-x-3 ${compacto ? '' : 'md:grid-cols-[36px_minmax(0,1.3fr)_minmax(0,0.6fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_150px]'}`}>
      <Iniciais nome={c.tecnico} cor={quitado ? undefined : 'var(--primary-ink)'} />
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-semibold">{c.tecnico}</span>
        <span className="block truncate text-[12px] text-soft">
          {c.praca ?? 'Sem praça'}
          <span className={compacto ? '' : 'md:hidden'}> · {c.os_qtd} OS · {pct(c.percentual)}</span>
        </span>
      </span>
      {!compacto && (
        <>
          <span className="hidden text-[12.5px] md:block"><span className="num font-semibold">{c.os_qtd}</span> <span className="text-soft">OS</span></span>
          <span className="hidden text-[12.5px] md:block"><span className="num font-medium">{dinheiroCurto(c.faturado)}</span> <span className="text-faint">faturado</span></span>
          <span className="hidden text-[12.5px] md:block"><span className="num font-medium">{pct(c.percentual)}</span> <span className="text-faint">· {dinheiroCurto(c.comissao)}</span></span>
        </>
      )}
      <span className="flex flex-col items-end">
        {quitado ? (
          <Pilula cor="var(--st-executado)">Quitado</Pilula>
        ) : (
          <>
            <span className="num font-display text-[15px] font-bold tracking-[-0.01em]">{formataDinheiro(c.a_pagar)}</span>
            <span className="num text-[11.5px] text-faint">{multa > 0 ? <span className="text-negative">− multa {dinheiroCurto(multa)}</span> : c.paga > 0 ? `já pago ${dinheiroCurto(c.paga)}` : 'a pagar'}</span>
          </>
        )}
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ painel */

function PainelTecnico({ c, os, multas, pagamentos, hoje, podeEditar, aoFechar }: {
  c: ComissaoTecnico; os: OsComissao[]; multas: TermoMulta[]; pagamentos: PagamentoComissao[]; hoje: string; podeEditar: boolean; aoFechar: () => void
}) {
  const toast = useToast()
  const router = useRouter()
  const [pendente, start] = useTransition()
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(os.map((o) => o.id)))
  const [data, setData] = useState(hoje)
  const [termos, setTermos] = useState<Set<string>>(() => new Set(multas.map((t) => t.id)))
  const bruto = os.filter((o) => marcadas.has(o.id)).reduce((s, o) => s + o.comissao_valor, 0)
  const desconto = multas.filter((t) => termos.has(t.id)).reduce((s, t) => s + t.total, 0)
  const total = bruto - desconto
  const alternaTermo = (id: string) => setTermos((m) => {
    const n = new Set(m)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })
  const todas = marcadas.size === os.length && os.length > 0

  const alterna = (id: string) => setMarcadas((m) => {
    const n = new Set(m)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })

  const pagar = () => start(async () => {
    const ids = os.filter((o) => marcadas.has(o.id)).map((o) => o.id)
    const r = await pagarComissoes(c.tecnico_id, ids, data, multas.filter((t) => termos.has(t.id)).map((t) => t.id))
    if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
    toast(`${formataDinheiro(total)} pagos a ${c.tecnico.split(' ')[0]}${desconto > 0 ? ` (descontado ${formataDinheiro(desconto)} de multa)` : ''} · saída lançada`, {
      acao: { label: 'Ver no financeiro', fazer: () => router.push(`/financeiro?id=${r.data}`) },
    })
  })

  return (
    <>
      <PeekCabecalho titulo={c.tecnico} aoFechar={aoFechar} sub={<>{c.praca ?? 'Sem praça'} · {pct(c.percentual)} de comissão</>} />
      <PeekCorpo className="!pb-0">
        <div className="px-[22px] pb-1">
          <p className="text-[12px] text-soft">A pagar no período</p>
          <p className="num font-display text-[38px] font-bold leading-none tracking-[-0.04em]">{formataDinheiro(c.a_pagar)}</p>
        </div>
        <InfoGrade>
          <Info rotulo="OS no período">{c.os_qtd}</Info>
          <Info rotulo="Faturado">{formataDinheiro(c.faturado)}</Info>
          <Info rotulo="Comissão total">{formataDinheiro(c.comissao)}</Info>
          <Info rotulo="Já pago">{c.paga > 0 ? <span className="text-positive">{formataDinheiro(c.paga)}</span> : <span className="text-faint">nada ainda</span>}</Info>
        </InfoGrade>

        <PeekSecao titulo={`OS pendentes · ${os.length}`}
          acao={os.length > 0 && podeEditar && (
            <button type="button" onClick={() => setMarcadas(todas ? new Set() : new Set(os.map((o) => o.id)))} className="text-[12px] font-medium text-soft hover:text-fg">
              {todas ? 'Desmarcar todas' : 'Marcar todas'}
            </button>
          )}>
          {!os.length ? (
            <p className="px-[22px] pb-4 text-[13px] text-faint">Nenhuma OS pendente no período.</p>
          ) : (
            <div className="flex flex-col px-2.5 pb-3">
              {os.map((o) => {
                const on = marcadas.has(o.id)
                return (
                  <label key={o.id} className={`flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 transition-[background,opacity] hover:bg-surface-2 ${on ? '' : 'opacity-60'}`}>
                    <input type="checkbox" checked={on} disabled={!podeEditar} onChange={() => alterna(o.id)} className="peer sr-only" />
                    <span className={`grid size-[18px] shrink-0 place-items-center rounded-[6px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40 ${on ? 'bg-ink text-on-ink' : 'shadow-[inset_0_0_0_1.5px_var(--border-strong)]'}`}>
                      {on && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{o.cliente ?? 'Cliente'}</span>
                      <span className="block truncate text-[11.5px] text-soft"><span className="num">{o.numero}</span> · {ddmm(o.data_execucao)} · {o.problema ?? 'serviço'}</span>
                    </span>
                    <span className="text-right">
                      <span className="num block text-[13px] font-semibold">{formataDinheiro(o.comissao_valor)}</span>
                      <span className="num block text-[11px] text-faint">de {formataDinheiro(o.total)}{o.dividido ? ' (metade)' : ''}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          )}
        </PeekSecao>

        {multas.length > 0 && (
          <PeekSecao titulo={`Multas a descontar · ${multas.length}`}>
            <div className="flex flex-col px-2.5 pb-3">
              {multas.map((t) => {
                const on = termos.has(t.id)
                return (
                  <label key={t.id} className={`flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 transition-[background,opacity] hover:bg-surface-2 ${on ? '' : 'opacity-60'}`}>
                    <input type="checkbox" checked={on} disabled={!podeEditar} onChange={() => alternaTermo(t.id)} className="peer sr-only" />
                    <span className={`grid size-[18px] shrink-0 place-items-center rounded-[6px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40 ${on ? 'bg-ink text-on-ink' : 'shadow-[inset_0_0_0_1.5px_var(--border-strong)]'}`}>
                      {on && <Check size={12} strokeWidth={3} />}
                    </span>
                    <CarFront size={16} className="shrink-0 text-soft" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">Termo de multa Nº {String(t.numero).padStart(5, '0')}</span>
                      <span className="block truncate text-[11.5px] text-soft">assinado {t.assinado_em ? ddmm(t.assinado_em.slice(0, 10)) : ''} · desconto à vista</span>
                    </span>
                    <span className="num text-[13px] font-semibold text-negative">− {formataDinheiro(t.total)}</span>
                  </label>
                )
              })}
              {desconto > bruto && (
                <p className="px-3 pt-1 text-[12px] font-medium text-negative">A multa é maior que a comissão marcada. Desmarque a multa e desconte no próximo pagamento.</p>
              )}
            </div>
          </PeekSecao>
        )}

        <PeekSecao titulo="Pagamentos anteriores">
          {pagamentos.length ? (
            <div className="pb-5">
              <LinhaTempo itens={pagamentos.slice(0, 6).map((x) => ({
                id: x.id, cor: 'var(--st-executado)',
                texto: <><b className="num font-semibold text-fg">{formataDinheiro(x.valor)}</b> · <span className="num">{ddmm(x.pago_em)}</span> · {x.descricao.split('·').slice(-1)[0].trim()}</>,
              }))} />
            </div>
          ) : <p className="px-[22px] pb-5 text-[13px] text-faint">Nenhum pagamento recente.</p>}
        </PeekSecao>
      </PeekCorpo>

      {podeEditar && os.length > 0 && (
        <footer className="shrink-0 border-t border-line bg-surface px-[22px] py-3.5">
          <div className="mb-2.5 flex items-baseline justify-between gap-3">
            <span className="text-[12.5px] text-soft">
              <span className="num font-semibold text-fg">{marcadas.size}</span> de {os.length} OS selecionadas
              {desconto > 0 && <span className="block text-[11.5px]"><span className="num">{formataDinheiro(bruto)}</span> − multa <span className="num">{formataDinheiro(desconto)}</span></span>}
            </span>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={total} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.14 }}
                className="num font-display text-[20px] font-bold tracking-[-0.02em]">{formataDinheiro(total)}</motion.span>
            </AnimatePresence>
          </div>
          <div className="flex gap-2">
            <span className="w-[148px] shrink-0">
              <input type="date" value={data} max={hoje} onChange={(e) => setData(e.target.value)} aria-label="Data do pagamento" title="Data do pagamento" className={inputCls} />
            </span>
            <button type="button" onClick={pagar} disabled={pendente || !marcadas.size || !data || total < 0} className={`${btn.primario} flex-1`}>
              <HandCoins size={16} /> {pendente ? 'Pagando…' : 'Pagar comissão'}
            </button>
          </div>
        </footer>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ histórico */

function Historico({ pagamentos, nomeTec, hoje, aoAbrir }: {
  pagamentos: PagamentoComissao[]; nomeTec: Map<string, string>; hoje: string; aoAbrir: (id: string) => void
}) {
  if (!pagamentos.length) return null
  return (
    <section className="mt-3.5 rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
      <header className="mb-3">
        <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">Histórico de pagamentos</h2>
        <p className="mt-0.5 text-[12.5px] text-faint">cada pagamento vira uma saída em Financeiro · Comissão de técnico</p>
      </header>
      <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
        {pagamentos.map((x) => {
          const nome = x.descricao.split('·')[1]?.trim() ?? 'Técnico'
          const temNoPeriodo = nomeTec.has(x.tecnico_id)
          return (
            <button key={x.id} type="button" disabled={!temNoPeriodo} onClick={() => aoAbrir(x.tecnico_id)}
              className="flex items-center gap-3 border-b border-line py-2.5 text-left last:border-0 enabled:hover:opacity-80 md:[&:nth-last-child(2)]:border-0">
              <span className="num w-[70px] shrink-0 text-[12px] text-soft">{rotuloDia(x.pago_em, hoje)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{nome}</span>
                <span className="block truncate text-[11.5px] text-faint">{x.descricao.split('·').slice(-1)[0].trim()}</span>
              </span>
              <span className="num shrink-0 text-[13px] font-semibold">{formataDinheiro(x.valor)}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
