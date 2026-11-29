'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChamadoRapido, BotaoSalvarChamado, type DadosChamadoRapido } from '@/components/chamado/ChamadoRapido'
import { Cabecalho } from '@/components/ui'

export function NovoChamadoPagina({ dados }: { dados: DadosChamadoRapido }) {
  const router = useRouter()
  const [salvando, setSalvando] = useState(false)
  return (
    <div className="mx-auto max-w-[760px]">
      <Cabecalho titulo="Novo chamado" sub={`${dados.pracaNome} · ${dados.marcaNome}`} voltar={<Link href="/chamados" className="hover:text-fg">← Chamados</Link>} />
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <ChamadoRapido dados={dados} aoMudarSalvando={setSalvando}
          aoSalvar={(c, status) => router.push(`/chamados/${c.id}${status === 'agendado' ? '?romaneio=1' : ''}`)} />
        <div className="sticky bottom-0 border-t border-line bg-surface px-5 py-3"><BotaoSalvarChamado salvando={salvando} /></div>
      </div>
    </div>
  )
}
