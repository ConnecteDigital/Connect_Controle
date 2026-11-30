'use client'

import { useEffect, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { X } from 'lucide-react'
import { useMontado } from './useMontado'

/* =====================================================================
   Padrão "lista + painel ao lado" das telas de trabalho (chamados,
   orçamentos, OS, financeiro). Clicar numa linha abre o painel sem trocar
   de página; no desktop ele fica à direita, no celular sobe como folha.
   O id selecionado vive na URL (?id=) via history.replaceState, então dá
   para mandar o link, e o voltar do navegador não vira bagunça.
   ===================================================================== */

/** Lê/grava o `?id=` sem navegação (o App Router sincroniza useSearchParams). */
export function selecionarNaUrl(id: string | null, chave = 'id') {
  const url = new URL(window.location.href)
  if (id) url.searchParams.set(chave, id)
  else url.searchParams.delete(chave)
  window.history.replaceState(null, '', url.toString())
}

/** Grade lista | painel. Abaixo de `lg` o painel vira folha de baixo. */
export function AreaPeek({ lista, peek, aberto, aoFechar }: {
  lista: ReactNode
  peek: ReactNode
  aberto: boolean
  aoFechar: () => void
}) {
  const montado = useMontado()
  const desktop = useDesktop()
  useEffect(() => {
    if (!aberto) return
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const alvo = e.target as HTMLElement | null
      if (alvo?.closest('input,textarea,select,[role=dialog]')) return
      aoFechar()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [aberto, aoFechar])

  return (
    <div className={`grid items-start gap-3.5 ${aberto ? 'lg:grid-cols-[minmax(0,1fr)_440px]' : 'grid-cols-[minmax(0,1fr)]'}`}>
      <div className="min-w-0">{lista}</div>
      {/* desktop: coluna fixa ao lado */}
      <AnimatePresence initial={false}>
        {aberto && desktop && (
          <motion.aside key="peek" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            className="sticky top-[76px] hidden max-h-[calc(100dvh-92px)] flex-col overflow-hidden rounded-[26px] bg-surface shadow-sombra lg:flex">
            {peek}
          </motion.aside>
        )}
      </AnimatePresence>
      {/* celular/tablet: folha de baixo */}
      {montado && !desktop && createPortal(
        <AnimatePresence>
          {aberto && (
            <div className="fixed inset-0 z-50 lg:hidden" key="folha">
              <motion.div className="absolute inset-0 bg-[#141210]/30 backdrop-blur-[3px]" onClick={aoFechar}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
              <motion.aside role="dialog" aria-modal="true"
                initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 38 }}
                drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
                onDragEnd={(_, i) => { if (i.offset.y > 120 || i.velocity.y > 600) aoFechar() }}
                className="absolute inset-x-0 bottom-0 top-10 flex flex-col overflow-hidden rounded-t-[26px] bg-surface shadow-float">
                <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line-strong" />
                {peek}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  )
}

const MQ = '(min-width: 1024px)'
/** true no desktop (≥ lg). No servidor assume desktop. */
export function useDesktop() {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(MQ); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) },
    () => window.matchMedia(MQ).matches,
    () => true,
  )
}

/** Cabeçalho do painel: título grande, linha de contexto e botão fechar. */
export function PeekCabecalho({ titulo, sub, aoFechar, acoes }: { titulo: ReactNode; sub?: ReactNode; aoFechar: () => void; acoes?: ReactNode }) {
  return (
    <header className="flex shrink-0 items-start gap-2.5 px-[22px] pb-3 pt-5">
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-display text-[23px] font-bold leading-tight tracking-[-0.025em]">{titulo}</h2>
        {sub && <div className="mt-0.5 text-[12px] text-soft">{sub}</div>}
      </div>
      {acoes}
      <button type="button" onClick={aoFechar} aria-label="Fechar" className="grid size-8 shrink-0 place-items-center rounded-full bg-chip text-soft transition-colors hover:text-fg">
        <X size={16} />
      </button>
    </header>
  )
}

/** Corpo rolável do painel. */
export function PeekCorpo({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`min-h-0 flex-1 overflow-y-auto pb-5 ${className}`}>{children}</div>
}

/**
 * Barrinhas de etapas (funil). `feitas` ficam em tinta, a `atual` na cor
 * do status; rótulos embaixo com a atual em negrito.
 */
export function Etapas({ etapas, atual, cor, aoClicar }: {
  etapas: string[]
  atual: number
  cor: string
  aoClicar?: (i: number) => void
}) {
  return (
    <div className="px-[22px]">
      <div className="grid gap-[5px]" style={{ gridTemplateColumns: `repeat(${etapas.length}, minmax(0,1fr))` }}>
        {etapas.map((e, i) => (
          <motion.span key={e} layout className={`h-1.5 rounded-full ${i < atual ? 'bg-ink' : i === atual ? '' : 'bg-chip'}`}
            style={i === atual ? { background: cor } : undefined} />
        ))}
      </div>
      <div className="mt-1.5 grid pb-3.5 text-[11.5px] text-faint" style={{ gridTemplateColumns: `repeat(${etapas.length}, minmax(0,1fr))` }}>
        {etapas.map((e, i) => (
          <button key={e} type="button" disabled={!aoClicar} onClick={() => aoClicar?.(i)}
            className={`truncate text-left first:text-left last:text-right [&:not(:first-child):not(:last-child)]:text-center ${i === atual ? 'font-semibold text-fg' : ''} ${aoClicar ? 'hover:text-fg' : 'cursor-default'}`}>
            {e}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Caixa "Próximo passo" (fundo levemente diferente, contorno fino). */
export function Proximo({ titulo, children, className = '' }: { titulo: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`mx-3.5 rounded-[20px] bg-surface-2 p-3.5 shadow-[inset_0_0_0_1px_var(--border)] ${className}`}>
      <p className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">{titulo}</p>
      {children}
    </div>
  )
}

/** Balão estilo WhatsApp (prévia do romaneio). */
export function Bolha({ children }: { children: ReactNode }) {
  return <div className="mt-2.5 whitespace-pre-wrap break-words rounded-[4px_16px_16px_16px] bg-bolha px-3 py-2.5 text-[12.2px] leading-[1.5]">{children}</div>
}

/** Grade de informações (rótulo pequeno + valor). */
export function InfoGrade({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-4 gap-y-3 px-[22px] py-[18px]">{children}</div>
}
export function Info({ rotulo, children, largo, className = '' }: { rotulo: string; children: ReactNode; largo?: boolean; className?: string }) {
  return (
    <div className={`min-w-0 ${largo ? 'col-span-2' : ''} ${className}`}>
      <p className="text-[11.5px] text-faint">{rotulo}</p>
      <div className="text-[13.5px] font-medium">{children}</div>
    </div>
  )
}

/** Linha do tempo compacta (histórico). */
export function LinhaTempo({ itens }: { itens: { id: string | number; cor: string; texto: ReactNode }[] }) {
  return (
    <div className="flex flex-col gap-2.5 px-[22px] pb-2 text-[12px] text-soft">
      {itens.map((i) => (
        <div key={i.id} className="flex items-start gap-2.5">
          <span className="mt-[5px] size-[7px] shrink-0 rounded-full" style={{ background: i.cor }} />
          <span className="min-w-0">{i.texto}</span>
        </div>
      ))}
    </div>
  )
}

/** Título de seção dentro do painel. */
export function PeekSecao({ titulo, acao, children }: { titulo: ReactNode; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-line pt-4">
      <div className="mb-2 flex items-center justify-between px-[22px]">
        <p className="font-display text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">{titulo}</p>
        {acao}
      </div>
      {children}
    </section>
  )
}

/* ------------------------------------------------------------------ lista */

/** Classe da linha clicável da lista (selecionada = fundo + filete laranja). */
export const linhaLista = (selecionada: boolean) =>
  `w-full text-left rounded-2xl px-2.5 py-2.5 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${selecionada ? 'bg-hover shadow-[inset_3px_0_0_var(--primary)]' : 'hover:bg-surface-2'}`

/** Iniciais tingidas pela cor do status (36px, raio 12). */
export function IniciaisStatus({ nome, cor, className = '' }: { nome: string | null | undefined; cor: string; className?: string }) {
  const ini = (nome ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-xl font-display text-[12px] font-semibold ${className}`}
      style={{ color: cor, background: `color-mix(in srgb, ${cor} 12%, transparent)` } as CSSProperties}>
      {ini}
    </span>
  )
}

/** Folha da lista com cabeçalho grande (título, contexto, controles à direita). */
export function FolhaLista({ titulo, sub, direita, filtros, children }: {
  titulo: ReactNode; sub?: ReactNode; direita?: ReactNode; filtros?: ReactNode; children: ReactNode
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-[22px] bg-surface shadow-sombra sm:rounded-[26px]">
      <div className="flex flex-wrap items-end gap-3 px-4 pb-2.5 pt-[18px] sm:px-6 sm:pt-[22px]">
        <div className="min-w-0">
          <h1 className="font-display text-[26px] font-bold leading-[1.05] tracking-[-0.035em] sm:text-[30px]">{titulo}</h1>
          {sub && <p className="mt-1 text-[13px] text-soft">{sub}</p>}
        </div>
        {direita && <div className="ml-auto flex flex-wrap items-center gap-2">{direita}</div>}
      </div>
      {filtros && <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-3 pt-0.5 sm:px-6">{filtros}</div>}
      <div className="px-2 pb-3 sm:px-3.5">{children}</div>
    </section>
  )
}

/** Rótulo de grupo do dia ("HOJE · 5"). */
export function GrupoDia({ children }: { children: ReactNode }) {
  return <p className="px-2.5 pb-1 pt-3 font-display text-[11.5px] font-semibold uppercase tracking-[0.05em] text-faint first:pt-1">{children}</p>
}
