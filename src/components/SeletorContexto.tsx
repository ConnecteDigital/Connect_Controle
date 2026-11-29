'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { trocarContexto } from '@/app/actions/chamados'
import type { Contexto } from '@/lib/types'

interface Props {
  contexto: Contexto
  pracas: { id: string; nome: string }[]
  sites: { praca_id: string; marca_id: string }[]
  marcas: { id: string; nome: string; cor: string | null }[]
}

/** Praça primeiro, depois o site (marca). Troca na hora e recarrega a tela. */
export function SeletorContexto({ contexto, pracas, sites, marcas }: Props) {
  const router = useRouter()
  const [pendente, start] = useTransition()
  const marcasDaPraca = (pracaId: string) =>
    marcas.filter((m) => sites.some((s) => s.praca_id === pracaId && s.marca_id === m.id))

  function trocar(praca_id: string, marca_id: string) {
    start(async () => {
      const r = await trocarContexto({ praca_id, marca_id })
      if (!r.ok) alert(r.erro)
      router.refresh()
    })
  }

  return (
    <div className={`flex items-center gap-2 text-sm ${pendente ? 'opacity-60' : ''}`} data-testid="contexto">
      <select
        aria-label="Praça"
        value={contexto.praca_id}
        onChange={(e) => {
          const ms = marcasDaPraca(e.target.value)
          const manter = ms.find((m) => m.id === contexto.marca_id) ?? ms[0]
          if (manter) trocar(e.target.value, manter.id)
        }}
        className="rounded-md bg-[var(--sidebar-active)] px-2 py-1.5 text-[var(--sidebar-foreground)] outline-none"
      >
        {pracas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
      <div className="flex rounded-md bg-[var(--sidebar-active)] p-0.5">
        {marcasDaPraca(contexto.praca_id).map((m) => {
          const ativo = m.id === contexto.marca_id
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => !ativo && trocar(contexto.praca_id, m.id)}
              className={`rounded px-2.5 py-1 text-xs font-semibold ${ativo ? 'bg-[var(--primary)] text-black' : 'text-[var(--sidebar-foreground-soft)] hover:text-white'}`}
            >
              {m.nome}
            </button>
          )
        })}
      </div>
    </div>
  )
}
