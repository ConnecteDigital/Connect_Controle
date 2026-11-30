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
      <div className="overflow-hidden rounded-[26px] bg-surface shadow-sombra">
        <ChamadoRapido dados={dados} aoMudarSalvando={setSalvando}
          aoSalvar={(c, status) => router.push(`/chamados?id=${c.id}${status === "agendado" ? "&romaneio=1" : status === "aprovado" ? "&os=1" : ""}`)} />
        <div className="sticky bottom-0 border-t border-line bg-surface px-6 py-3.5"><BotaoSalvarChamado salvando={salvando} /></div>
      </div>
    </div>
  )
}
