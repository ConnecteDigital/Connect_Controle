'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Check, Minus, ReceiptText, Sparkles } from 'lucide-react'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { Vazio, btn, chipFiltro } from '@/components/ui'
import { FolhaLista, GrupoDia } from '@/components/peek'
import { abaDaNota, rotuloPeriodo, type AbaNota, type OsNota } from '@/lib/db/financeiro'
import {
  BarraFiltros, Pilula, TopoTela, ddmm, dinheiroCurto, rotuloDia, type FiltroTela, type PracaOpcao,
} from '@/app/(app)/financeiro/comum'

export interface TelaNotasProps {
  base: string
  filtro: FiltroTela
  hoje: string
  pracas: PracaOpcao[]
  marcas: { id: string; nome_curto: string; cor: string | null }[]
  itens: OsNota[]
  abaInicial?: AbaNota
}

const PAGAMENTO: Record<OsNota['status_pagamento'], { rotulo: string; cor: string }> = {
  pago: { rotulo: 'Pago', cor: 'var(--st-executado)' },
  parcial: { rotulo: 'Parcial', cor: 'var(--warning)' },
  pendente: { rotulo: 'A receber', cor: 'var(--st-chamado)' },
}

const ROTULO_ABA: Record<AbaNota, string> = { sem: 'Sem nota', emitidas: 'Emitidas', erro: 'Com erro' }

export function TelaNotas({ base, filtro, hoje, pracas, marcas, itens, abaInicial = 'sem' }: TelaNotasProps) {
  const [aba, setAba] = useState<AbaNota>(abaInicial)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const pracaNome = filtro.praca_id ? pracas.find((x) => x.id === filtro.praca_id)?.nome ?? 'Praça' : 'Rede toda'
  const quando = rotuloPeriodo(filtro.inicio, filtro.fim, hoje)
  const pracaDe = new Map(pracas.map((p) => [p.id, p.nome]))
  const marcaDe = new Map(marcas.map((m) => [m.id, m]))

  const porAba: Record<AbaNota, OsNota[]> = { sem: [], emitidas: [], erro: [] }
  for (const o of itens) porAba[abaDaNota(o)].push(o)
  const lista = porAba[aba]
  const semNotaValor = porAba.sem.reduce((s, o) => s + o.total, 0)
  const selecionaveis = aba !== 'emitidas'
  const sel = lista.filter((o) => marcadas.has(o.os_id))
  const selValor = sel.reduce((s, o) => s + o.total, 0)
  const todas = lista.length > 0 && sel.length === lista.length

  const alterna = (id: string) => setMarcadas((m) => {
    const n = new Set(m)
    if (n.has(id)) n.delete(id)
    else n.add(id)
    return n
  })
  const trocaAba = (a: AbaNota) => { setAba(a); setMarcadas(new Set()) }

  const grupos: { dia: string; itens: OsNota[] }[] = []
  for (const o of lista) {
    const g = grupos[grupos.length - 1]
    if (g?.dia === o.data_execucao) g.itens.push(o)
    else grupos.push({ dia: o.data_execucao, itens: [o] })
  }

  return (
    <>
      <TopoTela
        titulo="Notas fiscais."
        frase={porAba.sem.length ? <>{porAba.sem.length} {porAba.sem.length === 1 ? 'OS sem nota' : 'OS sem nota'} {quando}.</> : <>Todas as OS com nota {quando}.</>}
        sub={<>{pracaNome} · {dinheiroCurto(semNotaValor)} em serviços ainda sem nota{porAba.erro.length ? <> · <span className="text-negative">{porAba.erro.length} com erro</span></> : null}</>}
      />
      <BarraFiltros base={base} filtro={filtro} pracas={pracas} />

      <FolhaLista
        titulo="OS executadas"
        sub={<>{pracaNome} · {quando} · selecione para emitir em lote</>}
        direita={
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-primary-soft px-2.5 py-1 text-[11.5px] font-semibold text-primary-ink">Em breve</span>
            <button type="button" disabled className={btn.tinta} title="A emissão automática entra quando a integração com a prefeitura estiver configurada.">
              <ReceiptText size={16} /> Emitir notas{sel.length ? ` (${sel.length})` : ''}
            </button>
          </div>
        }
        filtros={(['sem', 'emitidas', 'erro'] as AbaNota[]).map((a) => (
          <button key={a} type="button" onClick={() => trocaAba(a)} className={chipFiltro(aba === a)}>
            {a === 'erro' && porAba.erro.length > 0 && aba !== a && <span className="size-1.5 rounded-full bg-negative" />}
            {ROTULO_ABA[a]}
            <span className={`num ${aba === a ? 'opacity-60' : 'text-faint'}`}>{porAba[a].length}</span>
          </button>
        ))}
      >
        {/* aviso: emissão ainda não ligada */}
        <div className="mx-2 mb-2 mt-1 flex items-start gap-3 rounded-[18px] bg-surface-2 px-4 py-3 shadow-[inset_0_0_0_1px_var(--border)] sm:mx-2.5">
          <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-ink"><Sparkles size={14} /></span>
          <p className="text-[12.5px] leading-snug text-soft">
            <b className="font-semibold text-fg">Emissão automática em breve.</b> A emissão automática entra quando a integração com a prefeitura estiver configurada.
            Até lá, use esta lista para conferir o que falta emitir.
          </p>
        </div>

        {/* barra de seleção */}
        {selecionaveis && lista.length > 0 && (
          <div className="flex h-10 items-center gap-3 px-2.5">
            <Caixa estado={todas ? 'sim' : sel.length ? 'parcial' : 'nao'} rotulo="Selecionar todas"
              aoClicar={() => setMarcadas(todas ? new Set() : new Set(lista.map((o) => o.os_id)))} />
            <AnimatePresence mode="wait" initial={false}>
              {sel.length ? (
                <motion.p key="sel" initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }} className="text-[12.5px]">
                  <b className="num font-semibold">{sel.length}</b> <span className="text-soft">{sel.length === 1 ? 'selecionada' : 'selecionadas'} ·</span> <b className="num font-semibold">{formataDinheiro(selValor)}</b>
                </motion.p>
              ) : (
                <motion.p key="dica" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }} className="text-[12.5px] text-faint">
                  Selecionar todas ({lista.length})
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        )}

        {!lista.length ? (
          <Vazio titulo={aba === 'sem' ? 'Nenhuma OS sem nota' : aba === 'erro' ? 'Nenhuma nota com erro' : 'Nenhuma nota emitida'}>
            {aba === 'emitidas' ? 'As notas emitidas no período aparecem aqui, com número e PDF.' : `Nada pendente ${quando}.`}
          </Vazio>
        ) : grupos.map((g) => (
          <div key={g.dia}>
            <GrupoDia>{rotuloDia(g.dia, hoje)} · {g.itens.length}</GrupoDia>
            {g.itens.map((o) => {
              const on = marcadas.has(o.os_id)
              const marca = marcaDe.get(o.marca_id)
              const pg = PAGAMENTO[o.status_pagamento]
              return (
                <div key={o.os_id} role={selecionaveis ? 'checkbox' : undefined} aria-checked={selecionaveis ? on : undefined} tabIndex={selecionaveis ? 0 : -1}
                  onClick={() => selecionaveis && alterna(o.os_id)}
                  onKeyDown={(e) => { if (selecionaveis && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); alterna(o.os_id) } }}
                  className={`grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-2xl px-2.5 py-2.5 transition-colors md:grid-cols-[auto_96px_minmax(0,1.5fr)_minmax(0,1fr)_120px_118px] ${selecionaveis ? 'cursor-pointer' : ''} ${on ? 'bg-hover shadow-[inset_3px_0_0_var(--primary)]' : 'hover:bg-surface-2'}`}>
                  {selecionaveis ? <Caixa estado={on ? 'sim' : 'nao'} /> : <span className="grid size-[18px] place-items-center text-positive"><Check size={15} strokeWidth={2.6} /></span>}
                  <span className="hidden md:block">
                    <span className="num block text-[12.5px] font-medium">{o.numero}</span>
                    <span className="num block text-[11.5px] text-faint">{ddmm(o.data_execucao)}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-semibold">{o.cliente ?? 'Cliente sem nome'}</span>
                    <span className="block truncate text-[12px] text-soft">
                      <span className="md:hidden"><span className="num">{o.numero}</span> · </span>
                      {[o.problema, o.bairro].filter(Boolean).join(' · ')}
                    </span>
                    {o.nota?.status === 'erro' && o.nota.mensagem && <span className="mt-0.5 block truncate text-[12px] text-negative">{o.nota.mensagem}</span>}
                  </span>
                  <span className="hidden min-w-0 items-center gap-1.5 truncate text-[12.5px] text-soft md:flex">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: marca?.cor ?? 'var(--foreground-faint)' }} />
                    <span className="truncate">{pracaDe.get(o.praca_id) ?? '—'} · {marca?.nome_curto ?? '—'}</span>
                  </span>
                  <span className="flex flex-col items-end gap-1 md:contents">
                    <span className="num text-right font-display text-[14.5px] font-semibold tracking-[-0.01em]">{formataDinheiro(o.total)}</span>
                    <span className="flex justify-end md:justify-self-end">
                      {aba === 'sem' ? <Pilula cor={pg.cor} className="!h-[22px] text-[11.5px]">{pg.rotulo}</Pilula>
                        : aba === 'erro' ? <Pilula cor="var(--negative)" className="!h-[22px] text-[11.5px]">Erro</Pilula>
                        : o.nota?.status === 'processando' ? <Pilula cor="var(--st-agendado)" className="!h-[22px] text-[11.5px]">Processando</Pilula>
                        : <Pilula cor="var(--st-executado)" className="!h-[22px] text-[11.5px]">Nº {o.nota?.numero ?? '—'}</Pilula>}
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        ))}
      </FolhaLista>
    </>
  )
}

function Caixa({ estado, aoClicar, rotulo }: { estado: 'sim' | 'nao' | 'parcial'; aoClicar?: () => void; rotulo?: string }) {
  const cls = `grid size-[18px] shrink-0 place-items-center rounded-[6px] transition-colors ${estado !== 'nao' ? 'bg-ink text-on-ink' : 'shadow-[inset_0_0_0_1.5px_var(--border-strong)]'}`
  const icone = estado === 'sim' ? <Check size={12} strokeWidth={3} /> : estado === 'parcial' ? <Minus size={12} strokeWidth={3} /> : null
  if (!aoClicar) return <span className={cls} aria-hidden>{icone}</span>
  return <button type="button" onClick={aoClicar} aria-label={rotulo} className={cls}>{icone}</button>
}
