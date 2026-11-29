'use client'

import { Plus } from 'lucide-react'
import { useApp } from '@/components/shell/AppShell'
import { btn, Kbd } from '@/components/ui'

export function BotaoNovoChamado() {
  const { abrirNovo } = useApp()
  return (
    <span className="hidden md:block">
      <button type="button" onClick={abrirNovo} className={btn.primario}>
        <Plus size={15} strokeWidth={2.4} /> Novo chamado <span className="ml-1"><Kbd>N</Kbd></span>
      </button>
    </span>
  )
}
