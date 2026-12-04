'use client'

import { useEffect, useState } from 'react'

// Falha passageira (internet oscilou, banco demorou): tenta de novo sozinho uma vez.
// Se falhar de novo logo em seguida, mostra o aviso com o botão — sem ficar em loop.
let ultimaTentativaAuto = 0

export default function ErroTela({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  const [tentando, setTentando] = useState(() => Date.now() - ultimaTentativaAuto > 20_000)

  useEffect(() => {
    console.error(error)
    if (!tentando) return
    ultimaTentativaAuto = Date.now()
    const t = setTimeout(() => { setTentando(false); unstable_retry() }, 800)
    return () => clearTimeout(t)
  }, [error, tentando, unstable_retry])

  if (tentando) {
    return <p className="px-2 py-16 text-center text-[13.5px] text-soft" aria-busy="true">Carregando de novo…</p>
  }

  return (
    <section className="mx-auto mt-10 flex max-w-md flex-col items-center gap-3 rounded-[26px] bg-surface px-6 py-10 text-center shadow-sombra">
      <h1 className="font-display text-[20px] font-bold tracking-[-0.02em]">Não deu para carregar esta tela</h1>
      <p className="text-[13.5px] text-soft">Geralmente é a internet oscilando ou o servidor demorando. Os dados estão salvos — é só tentar de novo.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => unstable_retry()}
          className="h-10 rounded-full bg-primary px-5 text-[13.5px] font-semibold text-on-primary hover:bg-primary-dark">
          Tentar de novo
        </button>
        <button type="button" onClick={() => window.location.reload()}
          className="h-10 rounded-full bg-chip px-5 text-[13.5px] font-semibold hover:bg-hover">
          Recarregar a página
        </button>
      </div>
      {error.digest && <p className="num mt-1 text-[11px] text-faint">código {error.digest}</p>}
    </section>
  )
}
