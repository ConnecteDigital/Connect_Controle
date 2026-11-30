'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { ArrowRight, Check, Phone, Plus, Search } from 'lucide-react'
import type { Contexto } from '@/lib/types'
import type { Linha } from './AppShell'
import { useMontado } from '@/components/useMontado'

interface Item {
  id: string
  grupo: string
  titulo: string
  detalhe?: string
  icone: React.ReactNode
  fazer: () => void
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/**
 * Ctrl+K: trocar de linha (praça · marca), ir para uma tela, criar chamado ou
 * buscar um chamado pelo telefone/número. Setas + Enter, Esc fecha.
 */
export function PaletaComandos({ aberta, aoFechar, linhas, atual, aoTrocarLinha, aoNovo, telas }: {
  aberta: boolean
  aoFechar: () => void
  linhas: Linha[]
  atual: Contexto
  aoTrocarLinha: (c: Contexto) => void
  aoNovo: (() => void) | null
  /** telas que este papel pode abrir */
  telas: { href: string; label: string; icone: React.ReactNode }[]
}) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const montado = useMontado()

  useEffect(() => {
    if (aberta) setTimeout(() => inputRef.current?.focus(), 0)
  }, [aberta])

  const itens = useMemo<Item[]>(() => {
    const fechar = (fn: () => void) => () => { aoFechar(); fn() }
    const base: Item[] = [
      ...(aoNovo ? [{ id: 'novo', grupo: 'Ações', titulo: 'Novo chamado', detalhe: 'N', icone: <Plus size={16} />, fazer: fechar(aoNovo) }] : []),
      ...telas.map<Item>((t) => ({ id: `ir-${t.href}`, grupo: 'Ir para', titulo: t.label, icone: t.icone, fazer: fechar(() => router.push(t.href)) })),
      ...linhas.map<Item>((l) => {
        const eAtual = l.praca_id === atual.praca_id && l.marca_id === atual.marca_id
        return {
          id: `linha-${l.praca_id}-${l.marca_id}`,
          grupo: 'Trocar de linha',
          titulo: `${l.praca} · ${l.marca}`,
          detalhe: l.telefone ?? undefined,
          icone: eAtual ? <Check size={16} className="text-primary" /> : <span className="size-2.5 rounded-full" style={{ background: l.cor ?? undefined }} />,
          fazer: fechar(() => !eAtual && aoTrocarLinha({ praca_id: l.praca_id, marca_id: l.marca_id })),
        }
      }),
    ]
    const t = norm(q.trim())
    if (!t) return base
    const filtrados = base.filter((i) => norm(`${i.titulo} ${i.detalhe ?? ''} ${i.grupo}`).includes(t))
    const digitos = q.replace(/\D/g, '')
    if (digitos.length >= 3 || /^ch-?\d+/i.test(q.trim())) {
      filtrados.unshift({
        id: 'buscar', grupo: 'Buscar', titulo: `Buscar chamado “${q.trim()}”`, detalhe: 'telefone, nome ou nº',
        icone: <Phone size={16} />, fazer: fechar(() => router.push(`/chamados?p=tudo&q=${encodeURIComponent(q.trim())}`)),
      })
    } else if (t.length >= 2) {
      filtrados.push({
        id: 'buscar-nome', grupo: 'Buscar', titulo: `Buscar chamados com “${q.trim()}”`,
        icone: <Search size={16} />, fazer: fechar(() => router.push(`/chamados?p=tudo&q=${encodeURIComponent(q.trim())}`)),
      })
    }
    return filtrados
  }, [q, linhas, atual, aoFechar, aoNovo, aoTrocarLinha, router, telas])

  if (!aberta || !montado) return null

  let grupoAnterior = ''
  return createPortal(
    <div className="fixed inset-0 z-[55] flex items-start justify-center px-4 pt-[12vh]">
      <div className="anim-aparece absolute inset-0 bg-[#141210]/30 backdrop-blur-[3px]" onClick={aoFechar} />
      <div role="dialog" aria-label="Busca e comandos" className="anim-baixo relative w-full max-w-[580px] overflow-hidden rounded-[26px] bg-surface shadow-float"
        onKeyDown={(e) => {
          if (e.key === 'Escape') aoFechar()
          else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, itens.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)) }
          else if (e.key === 'Enter') { e.preventDefault(); itens[sel]?.fazer() }
        }}>
        <div className="flex items-center gap-2.5 border-b border-line px-5">
          <Search size={17} className="text-faint" />
          <input ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setSel(0) }} placeholder="Trocar de linha, buscar telefone ou nº do chamado…"
            className="h-14 flex-1 bg-transparent text-[14.5px] outline-none placeholder:text-faint" />
        </div>
        <ul className="max-h-[52vh] overflow-y-auto p-1.5">
          {itens.map((i, idx) => {
            const cab = i.grupo !== grupoAnterior ? i.grupo : null
            grupoAnterior = i.grupo
            return (
              <li key={i.id}>
                {cab && <p className="px-2.5 pb-1 pt-2.5 font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">{cab}</p>}
                <button type="button" onMouseEnter={() => setSel(idx)} onClick={i.fazer}
                  className={`flex h-10 w-full items-center gap-3 rounded-xl px-2.5 text-left text-[13.5px] ${sel === idx ? 'bg-chip text-fg' : 'text-fg/90'}`}>
                  <span className="grid w-5 place-items-center text-soft">{i.icone}</span>
                  <span className="min-w-0 flex-1 truncate">{i.titulo}</span>
                  {i.detalhe && <span className="num font-mono text-[11.5px] text-faint">{i.detalhe}</span>}
                  {sel === idx && <ArrowRight size={14} className="text-faint" />}
                </button>
              </li>
            )
          })}
          {!itens.length && <li className="px-3 py-8 text-center text-[13px] text-soft">Nada encontrado.</li>}
        </ul>
      </div>
    </div>,
    document.body,
  )
}
