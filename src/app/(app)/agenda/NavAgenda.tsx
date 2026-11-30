'use client'

import { useRef, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'motion/react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { inicioDaSemana, somaDias as soma } from '@/lib/db/agenda'
import type { EscopoAgenda, Visao } from './montar'


const pilulaBase = 'flex h-[34px] items-center justify-center rounded-full text-[13px] transition-colors'

/** Navegação da Agenda: ‹ hoje ›, seletor de data, Dia | Semana e (master) marca | praça. */
export function NavAgenda({ base, data, hoje, visao, escopo, rotuloMarca }: {
  base: string
  data: string
  hoje: string
  visao: Visao
  escopo: EscopoAgenda | null
  rotuloMarca: string
}) {
  const router = useRouter()
  const [, start] = useTransition()
  const seletor = useRef<HTMLInputElement>(null)

  const href = (p: { d?: string; v?: Visao; ver?: EscopoAgenda | null }) => {
    const q = new URLSearchParams()
    const d = p.d ?? data
    const v = p.v ?? visao
    const ver = p.ver === undefined ? escopo : p.ver
    if (d !== hoje) q.set('d', d)
    if (v !== 'dia') q.set('v', v)
    if (ver && ver !== 'praca') q.set('ver', ver)
    const s = q.toString()
    return s ? `${base}?${s}` : base
  }
  const passo = visao === 'dia' ? 1 : 7
  const ehHoje = visao === 'dia' ? data === hoje : inicioDaSemana(hoje) === inicioDaSemana(data)

  const abrirSeletor = () => {
    const el = seletor.current
    if (!el) return
    try { el.showPicker() } catch { el.focus() }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* ‹ hoje › */}
      <nav aria-label={visao === 'dia' ? 'Dia' : 'Semana'} className="flex items-center gap-0.5 rounded-full bg-surface p-1 shadow-sombra">
        <Link href={href({ d: soma(data, -passo) })} scroll={false} aria-label={visao === 'dia' ? 'Dia anterior' : 'Semana anterior'}
          className={`${pilulaBase} w-[34px] text-soft hover:bg-chip hover:text-fg`}>
          <ChevronLeft size={17} />
        </Link>
        <Link href={href({ d: hoje })} scroll={false} aria-current={ehHoje ? 'date' : undefined}
          className={`${pilulaBase} px-3.5 ${ehHoje ? 'bg-ink font-semibold text-on-ink' : 'text-soft hover:bg-chip hover:text-fg'}`}>
          {visao === 'dia' ? 'Hoje' : 'Esta semana'}
        </Link>
        <Link href={href({ d: soma(data, passo) })} scroll={false} aria-label={visao === 'dia' ? 'Próximo dia' : 'Próxima semana'}
          className={`${pilulaBase} w-[34px] text-soft hover:bg-chip hover:text-fg`}>
          <ChevronRight size={17} />
        </Link>
      </nav>

      {/* seletor de data */}
      <div className="relative">
        <button type="button" onClick={abrirSeletor}
          className="flex h-[42px] items-center gap-2 rounded-full bg-surface pl-3.5 pr-4 text-[13px] shadow-sombra transition-colors hover:text-fg">
          <CalendarDays size={16} className="text-soft" />
          <span className="num font-medium">{data.slice(8, 10)}/{data.slice(5, 7)}/{data.slice(0, 4)}</span>
        </button>
        <input ref={seletor} type="date" value={data} tabIndex={-1} aria-label="Escolher data"
          onChange={(e) => { const v = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) start(() => router.push(href({ d: v }), { scroll: false })) }}
          className="pointer-events-none absolute bottom-0 left-0 h-0 w-full opacity-0" />
      </div>

      {/* Dia | Semana */}
      <Segm itens={[{ v: 'dia', l: 'Dia' }, { v: 'semana', l: 'Semana' }]} ativo={visao} id="visao" href={(v) => href({ v: v as Visao })} />

      {escopo && (
        <Segm itens={[{ v: 'marca', l: 'Esta marca', t: `Só ${rotuloMarca}` }, { v: 'praca', l: 'Praça toda' }]} ativo={escopo} id="escopo"
          href={(v) => href({ ver: v as EscopoAgenda })} />
      )}
    </div>
  )
}

function Segm({ itens, ativo, id, href }: { itens: { v: string; l: string; t?: string }[]; ativo: string; id: string; href: (v: string) => string }) {
  return (
    <div className="flex items-center gap-0.5 rounded-full bg-surface p-1 shadow-sombra">
      {itens.map((i) => {
        const on = i.v === ativo
        return (
          <Link key={i.v} href={href(i.v)} scroll={false} title={i.t} aria-current={on ? 'page' : undefined}
            className={`relative ${pilulaBase} px-3.5 ${on ? 'font-semibold text-on-ink' : 'text-soft hover:text-fg'}`}>
            {on && <motion.span layoutId={`agenda-${id}`} className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
            <span className="relative">{i.l}</span>
          </Link>
        )
      })}
    </div>
  )
}
