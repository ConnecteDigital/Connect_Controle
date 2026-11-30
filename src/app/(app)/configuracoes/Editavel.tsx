'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Check, Loader2 } from 'lucide-react'
import { useToast } from '@/components/Toast'

/* =====================================================================
   Campos que se editam no lugar (painel do técnico, marcas, praças):
   parecem texto; ao passar o mouse ganham fundo; ao focar viram campo.
   Salvam ao sair do campo (ou Enter) e mostram um "salvo" discreto.
   ===================================================================== */

type Salvar = (v: string) => Promise<{ ok: true } | { ok: false; erro: string }>

const campoCls =
  'w-[calc(100%+20px)] min-w-0 h-9 rounded-xl bg-transparent px-2.5 -mx-2.5 text-[13.5px] font-medium text-fg placeholder:font-normal placeholder:text-faint outline-none border border-transparent transition-[background,border,box-shadow] hover:bg-chip focus:bg-surface focus:border-primary focus:shadow-[0_0_0_4px_var(--primary-soft)] disabled:hover:bg-transparent'

function useSalvar(aoSalvar: Salvar) {
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [salvo, setSalvo] = useState(0)
  const salvar = (v: string, desfazer: () => void) =>
    start(async () => {
      const r = await aoSalvar(v)
      if (!r.ok) {
        desfazer()
        toast(r.erro, { tipo: 'erro' })
        return
      }
      const n = Date.now()
      setSalvo(n)
      setTimeout(() => setSalvo((s) => (s === n ? 0 : s)), 1600)
    })
  return { pendente, salvo: salvo > 0, salvar }
}

export function Estado({ pendente, salvo }: { pendente: boolean; salvo: boolean }) {
  return (
    <span className="pointer-events-none inline-flex h-4 items-center">
      <AnimatePresence initial={false} mode="wait">
        {pendente ? (
          <motion.span key="p" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-faint">
            <Loader2 size={12} className="animate-spin" />
          </motion.span>
        ) : salvo ? (
          <motion.span key="s" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-positive">
            <Check size={12} strokeWidth={2.6} /> salvo
          </motion.span>
        ) : null}
      </AnimatePresence>
    </span>
  )
}

/** Texto editável no lugar. `formatar` aplica máscara enquanto digita. */
export function Editavel({ rotulo, valor, aoSalvar, placeholder, tipo = 'text', sufixo, formatar, desabilitado, className = '', inputClassName = '', largo }: {
  rotulo?: ReactNode
  valor: string
  aoSalvar: Salvar
  placeholder?: string
  tipo?: 'text' | 'tel' | 'url' | 'number' | 'email'
  sufixo?: ReactNode
  formatar?: (v: string) => string
  desabilitado?: boolean
  className?: string
  inputClassName?: string
  largo?: boolean
}) {
  const [texto, setTexto] = useState(valor)
  const [base, setBase] = useState(valor)
  if (valor !== base) { setBase(valor); setTexto(valor) }
  const { pendente, salvo, salvar } = useSalvar(aoSalvar)

  const confirmar = () => {
    if (texto.trim() === valor.trim()) { setTexto(valor); return }
    salvar(texto, () => setTexto(valor))
  }

  return (
    <div className={`min-w-0 ${largo ? 'col-span-2' : ''} ${className}`}>
      {rotulo && (
        <div className="flex items-center gap-2">
          <span className="text-[11.5px] text-faint">{rotulo}</span>
          <Estado pendente={pendente} salvo={salvo} />
        </div>
      )}
      <div className="relative flex items-center">
        <input type={tipo} value={texto} placeholder={placeholder} disabled={desabilitado || pendente}
          inputMode={tipo === 'number' ? 'decimal' : undefined}
          onChange={(e) => setTexto(formatar ? formatar(e.target.value) : e.target.value)}
          onBlur={confirmar}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') { setTexto(valor); requestAnimationFrame(() => (e.target as HTMLInputElement).blur()) }
          }}
          className={`${campoCls} ${sufixo ? 'pr-8' : ''} ${tipo === 'number' || tipo === 'tel' ? 'num' : ''} ${inputClassName}`} />
        {sufixo && <span className="pointer-events-none absolute right-0 text-[13px] text-faint">{sufixo}</span>}
        {!rotulo && <span className="absolute -right-1 top-1/2 -translate-y-1/2 translate-x-full pl-1"><Estado pendente={pendente} salvo={salvo} /></span>}
      </div>
    </div>
  )
}

/** Seleção editável no lugar (ex.: praça do técnico). */
export function SelecaoEditavel({ rotulo, valor, opcoes, aoSalvar, vazio, className = '' }: {
  rotulo: ReactNode
  valor: string
  opcoes: { v: string; l: string }[]
  aoSalvar: Salvar
  vazio?: string
  className?: string
}) {
  const [atual, setAtual] = useState(valor)
  const [base, setBase] = useState(valor)
  if (valor !== base) { setBase(valor); setAtual(valor) }
  const { pendente, salvo, salvar } = useSalvar(aoSalvar)
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="flex items-center gap-2">
        <span className="text-[11.5px] text-faint">{rotulo}</span>
        <Estado pendente={pendente} salvo={salvo} />
      </span>
      <select value={atual} disabled={pendente}
        onChange={(e) => { const v = e.target.value; setAtual(v); salvar(v, () => setAtual(valor)) }}
        className={`${campoCls} cursor-pointer appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23a7a197' stroke-width='2.4'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")] bg-[length:12px] bg-[right_10px_center] bg-no-repeat pr-7`}>
        {vazio !== undefined && <option value="">{vazio}</option>}
        {opcoes.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
    </label>
  )
}

/** Interruptor (ativo/inativo). */
export function Interruptor({ ligado, aoMudar, rotulo, desabilitado }: {
  ligado: boolean
  aoMudar: (v: boolean) => void
  rotulo?: string
  desabilitado?: boolean
}) {
  return (
    <button type="button" role="switch" aria-checked={ligado} aria-label={rotulo} disabled={desabilitado}
      onClick={() => aoMudar(!ligado)}
      className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:opacity-50 ${ligado ? 'bg-positive' : 'bg-line-strong'}`}>
      <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 36 }}
        className={`size-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,.25)] ${ligado ? 'ml-auto' : ''}`} />
    </button>
  )
}

/** Interruptor que salva sozinho. */
export function InterruptorSalvo({ ligado, aoSalvar, rotulo, desabilitado }: {
  ligado: boolean
  aoSalvar: (v: boolean) => Promise<{ ok: true } | { ok: false; erro: string }>
  rotulo?: string
  desabilitado?: boolean
}) {
  const [atual, setAtual] = useState(ligado)
  const [base, setBase] = useState(ligado)
  if (ligado !== base) { setBase(ligado); setAtual(ligado) }
  const { pendente, salvar } = useSalvar((v) => aoSalvar(v === '1'))
  return (
    <Interruptor ligado={atual} rotulo={rotulo} desabilitado={desabilitado || pendente}
      aoMudar={(v) => { setAtual(v); salvar(v ? '1' : '0', () => setAtual(ligado)) }} />
  )
}
