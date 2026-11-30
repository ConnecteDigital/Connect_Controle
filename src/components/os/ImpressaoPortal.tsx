'use client'

import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import { useMontado } from '@/components/useMontado'

const CSS = `
.os-impressao { display: none; }
@media print {
  body > *:not(.os-impressao) { display: none !important; }
  .os-impressao { display: block !important; }
}
`

/**
 * Para imprimir um documento que está dentro da casca do sistema (menu,
 * topo...): põe uma cópia direto no <body>, invisível na tela, e na
 * impressão esconde todo o resto. Assim sai só o documento, sem casca.
 */
export function ImpressaoPortal({ children }: { children: ReactNode }) {
  const montado = useMontado()
  if (!montado) return null
  return createPortal(
    <div className="os-impressao">
      <style>{CSS}</style>
      {children}
    </div>,
    document.body,
  )
}
