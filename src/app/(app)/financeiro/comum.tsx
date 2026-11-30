'use client'

import { useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { motion } from 'motion/react'
import { CalendarRange } from 'lucide-react'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { btn, chipFiltro, inputCls } from '@/components/ui'
import type { AtalhoFin } from '@/lib/db/financeiro'

/* =====================================================================
   Peças comuns de Financeiro, Comissões e Notas: cabeçalho em dois tons,
   barra de filtros (praça em pílulas + período) e formatadores.
   ===================================================================== */

export interface FiltroTela {
  praca_id: string | null
  per: AtalhoFin
  inicio: string
  fim: string
}

export interface PracaOpcao { id: string; nome: string }

const PILULA_PRACA = 'inline-flex h-8 shrink-0 items-center rounded-full bg-surface px-3.5 text-[12.5px] text-soft shadow-sombra transition-colors hover:text-fg'

const semCentavos = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
/** KPIs: acima de R$ 1 mil, sem centavos (cabe no cartão do celular). */
export const dinheiroKpi = (v: number) => (Math.abs(v) >= 1000 ? semCentavos.format(v).replace(/ /g, ' ') : formataDinheiro(v))
/** Frases: sem centavos sempre. */
export const dinheiroCurto = (v: number) => semCentavos.format(v).replace(/ /g, ' ')
export const ddmm = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '')

const DIA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
/** "Hoje", "Ontem", "Seg 24/11" */
export function rotuloDia(d: string, hoje: string): string {
  if (d === hoje) return 'Hoje'
  const [y, m, dd] = hoje.split('-').map(Number)
  if (d === new Date(Date.UTC(y, m - 1, dd - 1)).toISOString().slice(0, 10)) return 'Ontem'
  if (d === new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10)) return 'Amanhã'
  const [yy, mm, d2] = d.split('-').map(Number)
  return `${DIA[new Date(Date.UTC(yy, mm - 1, d2)).getUTCDay()]} ${ddmm(d)}${yy !== y ? `/${yy}` : ''}`
}

/** Monta a URL da tela mantendo os filtros. */
export function urlFiltro(base: string, f: FiltroTela, mudar: Record<string, string | null> = {}): string {
  const p = new URLSearchParams()
  const atual: Record<string, string | null> = {
    praca: f.praca_id,
    p: f.per === 'mes' ? null : f.per,
    de: f.per === 'custom' ? f.inicio : null,
    ate: f.per === 'custom' ? f.fim : null,
  }
  for (const [k, v] of Object.entries({ ...atual, ...mudar })) if (v) p.set(k, v)
  const qs = p.toString()
  return qs ? `${base}?${qs}` : base
}

/** Cabeçalho grande em dois tons (como a tela inicial aprovada). */
export function TopoTela({ titulo, frase, sub, acoes }: { titulo: string; frase: ReactNode; sub?: ReactNode; acoes?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pt-1 sm:mb-5">
      <div className="min-w-0">
        <h1 className="font-display text-[30px] font-bold leading-[1.04] tracking-[-0.04em] sm:text-[40px]">
          {titulo}
          <span className="block text-faint">{frase}</span>
        </h1>
        {sub && <p className="mt-2 text-[13.5px] text-soft">{sub}</p>}
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </div>
  )
}

/** Praça em pílulas ("Rede" + cada praça) e período (Mês / Mês passado / Personalizado). */
export function BarraFiltros({ base, filtro, pracas, extra = {} }: {
  base: string
  filtro: FiltroTela
  pracas: PracaOpcao[]
  /** parâmetros da tela que devem sobreviver à troca de filtro (ex.: aba) */
  extra?: Record<string, string | null>
}) {
  const [aberto, setAberto] = useState(false)
  const url = (mudar: Record<string, string | null>) => urlFiltro(base, filtro, { ...extra, ...mudar })
  const itensPer: { v: AtalhoFin; l: string }[] = [{ v: 'mes', l: 'Mês' }, { v: 'mes_passado', l: 'Mês passado' }]

  return (
    <div className="mb-4 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 sm:mx-0 sm:px-0" role="tablist" aria-label="Praça">
        {[{ id: null as string | null, nome: 'Rede' }, ...pracas].map((p) => {
          const ativo = filtro.praca_id === p.id
          return (
            <Link key={p.id ?? 'rede'} href={url({ praca: p.id })} scroll={false} role="tab" aria-selected={ativo}
              className={ativo ? chipFiltro(true) : PILULA_PRACA}>
              {p.nome}
            </Link>
          )
        })}
      </div>

      <div className="relative self-start lg:self-auto">
        <div className="inline-flex rounded-full bg-chip p-[3px] dark:bg-surface">
          {itensPer.map((i) => (
            <PerItem key={i.v} ativo={filtro.per === i.v} href={url({ p: i.v === 'mes' ? null : i.v, de: null, ate: null })}>{i.l}</PerItem>
          ))}
          <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}
            className={`relative flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12.5px] transition-colors ${filtro.per === 'custom' ? 'font-semibold text-fg' : 'text-soft hover:text-fg'}`}>
            {filtro.per === 'custom' && <motion.span layoutId="per-ativo" className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_2px_rgba(0,0,0,.08)] dark:bg-chip" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
            <CalendarRange size={13} className="relative" />
            <span className="relative num">{filtro.per === 'custom' ? `${ddmm(filtro.inicio)} – ${ddmm(filtro.fim)}` : 'Período'}</span>
          </button>
        </div>
        {aberto && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setAberto(false)} />
            <form action={base} method="get" onSubmit={() => setAberto(false)}
              className="anim-baixo absolute left-0 top-[calc(100%+8px)] z-40 flex w-[290px] flex-col gap-3 rounded-[20px] bg-surface p-4 shadow-float lg:left-auto lg:right-0">
              {filtro.praca_id && <input type="hidden" name="praca" value={filtro.praca_id} />}
              {Object.entries(extra).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
              <input type="hidden" name="p" value="custom" />
              <p className="font-display text-[14px] font-semibold">Período personalizado</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-[11.5px] text-soft">De<input type="date" name="de" required defaultValue={filtro.inicio} className={inputCls} /></label>
                <label className="flex flex-col gap-1 text-[11.5px] text-soft">Até<input type="date" name="ate" required defaultValue={filtro.fim} className={inputCls} /></label>
              </div>
              <button type="submit" className={`${btn.tinta} ${btn.pequeno}`}>Aplicar</button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}

function PerItem({ ativo, href, children }: { ativo: boolean; href: string; children: ReactNode }) {
  return (
    <Link href={href} scroll={false}
      className={`relative flex h-8 items-center whitespace-nowrap rounded-full px-3.5 text-[12.5px] transition-colors ${ativo ? 'font-semibold text-fg' : 'text-soft hover:text-fg'}`}>
      {ativo && <motion.span layoutId="per-ativo" className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_2px_rgba(0,0,0,.08)] dark:bg-chip" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
      <span className="relative">{children}</span>
    </Link>
  )
}

/** Pílula de status com cor livre (mesmo desenho do StatusPill). */
export function Pilula({ cor, children, className = '' }: { cor: string; children: ReactNode; className?: string }) {
  return <span className={`pill ${className}`} style={{ '--st': cor } as CSSProperties}>{children}</span>
}

/** Interruptor simples (sim/não). */
export function Chave({ ligado, aoMudar, children, dica }: { ligado: boolean; aoMudar: (v: boolean) => void; children: ReactNode; dica?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} onClick={() => aoMudar(!ligado)}
      className="flex w-full items-center gap-3 rounded-2xl bg-chip px-3.5 py-2.5 text-left transition-colors hover:bg-hover">
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-medium">{children}</span>
        {dica && <span className="block text-[11.5px] text-faint">{dica}</span>}
      </span>
      <span className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors ${ligado ? 'bg-ink dark:bg-primary' : 'bg-line-strong'}`}>
        <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 38 }}
          className={`absolute top-[3px] size-4 rounded-full bg-white shadow-sm ${ligado ? 'right-[3px]' : 'left-[3px]'}`} />
      </span>
    </button>
  )
}
