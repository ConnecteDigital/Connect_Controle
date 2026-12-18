'use client'

import Link from 'next/link'
import { ArrowLeft, Printer } from 'lucide-react'
import { btn } from '@/components/ui'

/** Topo da página de impressão do relatório (some na impressão). */
export function BarraRelatorio({ voltar, rotuloVoltar, titulo, sub }: { voltar: string; rotuloVoltar: string; titulo: string; sub: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
      <div>
        <Link href={voltar} className="inline-flex items-center gap-1.5 text-[12.5px] text-soft transition-colors hover:text-fg">
          <ArrowLeft size={14} /> {rotuloVoltar}
        </Link>
        <h1 className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em]">{titulo}</h1>
        <p className="mt-0.5 text-[12.5px] text-soft">{sub}</p>
      </div>
      <button type="button" onClick={() => window.print()} className={btn.primario}>
        <Printer size={15} /> Imprimir / salvar PDF
      </button>
    </div>
  )
}
