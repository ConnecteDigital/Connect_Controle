'use client'

import { useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useMontado } from './useMontado'

/**
 * Gaveta lateral (desktop) / folha de baixo (celular). Esc fecha.
 * O conteúdo de trás continua à vista — a atendente não perde o contexto.
 */
export function Gaveta({ aberta, aoFechar: fecharDireto, titulo, sub, largura = 'max-w-[760px]', children, rodape, fecharFora = true, confirmarFechar }: {
  aberta: boolean
  aoFechar: () => void
  /** clicar fora fecha? (não, em formulário: perde o que foi digitado) */
  fecharFora?: boolean
  /** se devolver texto, pergunta antes de fechar (ex.: há dados digitados) */
  confirmarFechar?: () => string | null
  titulo: React.ReactNode
  sub?: React.ReactNode
  largura?: string
  children: React.ReactNode
  rodape?: React.ReactNode
}) {
  const montado = useMontado()
  const aoFechar = useCallback(() => {
    const pergunta = confirmarFechar?.()
    if (pergunta && !window.confirm(pergunta)) return
    fecharDireto()
  }, [confirmarFechar, fecharDireto])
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
      <div className="anim-aparece absolute inset-0 bg-[#141210]/30 backdrop-blur-[3px]" onClick={fecharFora ? aoFechar : undefined} />
      <aside role="dialog" aria-modal="true"
        className={`absolute inset-x-0 bottom-0 top-8 flex flex-col overflow-hidden rounded-t-[26px] bg-surface shadow-float md:inset-y-3 md:left-auto md:right-3 md:top-3 md:w-full md:rounded-[26px] anim-baixo md:anim-direita ${largura}`}>
        <header className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-[20px] font-bold tracking-[-0.025em]">{titulo}</h2>
            {sub && <div className="mt-0.5 text-[12.5px] text-soft">{sub}</div>}
          </div>
          <button type="button" onClick={aoFechar} className="inline-flex size-8 items-center justify-center rounded-full bg-chip text-soft hover:text-fg" aria-label="Fechar">
            <X size={18} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {rodape && <footer className="border-t border-line px-6 py-3.5 pb-safe">{rodape}</footer>}
      </aside>
    </div>,
    document.body,
  )
}
