'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

interface Aviso {
  id: number
  texto: string
  tipo: 'ok' | 'erro'
  acao?: { label: string; fazer: () => void }
}

type Mostrar = (texto: string, opcoes?: { tipo?: 'ok' | 'erro'; acao?: Aviso['acao']; duracao?: number }) => void

const Ctx = createContext<Mostrar>(() => {})

/** Avisos curtos no canto (sobrevivem à troca de tela). Ação opcional, ex.: "Desfazer". */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([])
  const seq = useRef(0)

  const fechar = useCallback((id: number) => setAvisos((a) => a.filter((x) => x.id !== id)), [])
  const mostrar = useCallback<Mostrar>((texto, o = {}) => {
    const id = ++seq.current
    setAvisos((a) => [...a.slice(-2), { id, texto, tipo: o.tipo ?? 'ok', acao: o.acao }])
    setTimeout(() => fechar(id), o.duracao ?? (o.acao ? 6000 : 3000))
  }, [fechar])

  return (
    <Ctx.Provider value={mostrar}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end md:pr-6" aria-live="polite">
        {avisos.map((a) => (
          <div key={a.id} role="status"
            className="anim-baixo pointer-events-auto flex max-w-md items-center gap-3 rounded-full bg-[#141210] px-5 py-3 text-[13px] text-white dark:bg-[#2a282f] shadow-float">
            <span className={`size-1.5 shrink-0 rounded-full ${a.tipo === 'erro' ? 'bg-[#f87171]' : 'bg-primary'}`} />
            <span className="min-w-0">{a.texto}</span>
            {a.acao && (
              <button type="button" className="ml-1 shrink-0 font-semibold text-primary hover:underline"
                onClick={() => { a.acao!.fazer(); fechar(a.id) }}>
                {a.acao.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

export function useToast() {
  return useContext(Ctx)
}

/** Atalho de teclado global (ignora quando digitando num campo). */
export function useAtalho(tecla: string, fn: (e: KeyboardEvent) => void, opcoes: { comMeta?: boolean } = {}) {
  const ref = useRef(fn)
  useEffect(() => { ref.current = fn })
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      const digitando = alvo.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName)
      if (opcoes.comMeta) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === tecla) { e.preventDefault(); ref.current(e) }
      } else if (!digitando && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === tecla) {
        e.preventDefault(); ref.current(e)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [tecla, opcoes.comMeta])
}
