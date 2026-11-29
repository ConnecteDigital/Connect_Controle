'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { negativarCliente } from '@/app/actions/clientes'
import { btnSecundario } from '@/components/ui'

export function Negativar({ id, negativado, motivo }: { id: string; negativado: boolean; motivo: string | null }) {
  const router = useRouter()
  const [pendente, start] = useTransition()
  return (
    <button type="button" disabled={pendente} className={negativado ? btnSecundario : `${btnSecundario} text-red-700`}
      onClick={() => {
        const m = negativado ? null : prompt('Motivo para negativar o cliente:', motivo ?? '')
        if (!negativado && m === null) return
        start(async () => {
          const r = await negativarCliente(id, !negativado, m ?? undefined)
          if (!r.ok) alert(r.erro)
          router.refresh()
        })
      }}>
      {negativado ? 'Tirar negativação' : 'Negativar cliente'}
    </button>
  )
}
