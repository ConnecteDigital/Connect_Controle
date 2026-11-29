'use client'

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useMontado } from './useMontado'

/**
 * Gaveta lateral (desktop) / folha de baixo (celular). Esc fecha.
 * O conteúdo de trás continua à vista — a atendente não perde o contexto.
 */
export function Gaveta({ aberta, aoFechar, titulo, sub, largura = 'max-w-[760px]', children, rodape }: {
  aberta: boolean
  aoFechar: () => void
  titulo: React.ReactNode
  sub?: React.ReactNode
  largura?: string
  children: React.ReactNode
  rodape?: React.ReactNode
}) {
  const montado = useMontado()
  useEffect(() => {
    if (!aberta) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar()
    window.addEventListener('keydown', h)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', h)
      document.body.style.overflow = overflow
    }
  }, [aberta, aoFechar])

  if (!aberta || !montado) return null
  return createPortal(
    <div className="fixed inset-0 z-50">
      <div className="anim-aparece absolute inset-0 bg-black/35 backdrop-blur-[2px]" onClick={aoFechar} />
      <aside role="dialog" aria-modal="true"
        className={`absolute inset-x-0 bottom-0 top-8 flex flex-col rounded-t-2xl bg-bg shadow-float md:inset-y-0 md:left-auto md:right-0 md:top-0 md:w-full md:rounded-none md:rounded-l-2xl anim-baixo md:anim-direita ${largura}`}>
        <header className="flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-3.5 md:rounded-tl-2xl max-md:rounded-t-2xl">
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold tracking-[-0.01em]">{titulo}</h2>
            {sub && <div className="mt-0.5 text-[12.5px] text-soft">{sub}</div>}
          </div>
          <button type="button" onClick={aoFechar} className="inline-flex size-8 items-center justify-center rounded-lg text-soft hover:bg-hover hover:text-fg" aria-label="Fechar">
            <X size={18} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {rodape && <footer className="border-t border-line bg-surface px-5 py-3 pb-safe md:rounded-bl-2xl">{rodape}</footer>}
      </aside>
    </div>,
    document.body,
  )
}
