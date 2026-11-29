'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { gerarRomaneio } from '@/app/actions/chamados'
import { Card, btnPrimario, btnSecundario } from '@/components/ui'

/**
 * Gera o romaneio pronto. O WhatsApp não deixa abrir um grupo específico já
 * com texto, então são dois caminhos de 2 cliques:
 *   1) "Enviar no WhatsApp" → escolhe o grupo e envia;
 *   2) "Copiar e abrir o grupo" (se o técnico tem link do grupo) → cola e envia.
 */
export function Romaneio({ chamadoId, enviadoEm, destaque }: { chamadoId: string; enviadoEm: string | null; destaque: boolean }) {
  const router = useRouter()
  const [pendente, start] = useTransition()
  const [dados, setDados] = useState<{ texto: string; link: string; grupo: string | null } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)

  function gerar() {
    setErro(null)
    start(async () => {
      const r = await gerarRomaneio(chamadoId)
      if (r.ok) {
        setDados(r.data)
        router.refresh()
      } else setErro(r.erro)
    })
  }

  async function copiar(abrirGrupo: boolean) {
    if (!dados) return
    try {
      await navigator.clipboard.writeText(dados.texto)
      setCopiado(true)
    } catch {
      setErro('Não deu para copiar automaticamente — selecione o texto.')
    }
    if (abrirGrupo && dados.grupo) window.open(dados.grupo, '_blank')
  }

  return (
    <Card titulo="Romaneio" className={destaque && !dados ? 'ring-2 ring-[var(--primary)]' : ''}>
      {!dados ? (
        <>
          <button type="button" onClick={gerar} disabled={pendente} className={`${btnPrimario} w-full py-3`} data-testid="gerar-romaneio">
            {pendente ? 'Montando…' : '📲 Enviar romaneio'}
          </button>
          {enviadoEm && <p className="mt-2 text-xs text-[var(--foreground-soft)]">Último envio: {new Date(enviadoEm).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}</p>}
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <pre className="whitespace-pre-wrap rounded-lg bg-[var(--background)] p-3 text-xs" data-testid="texto-romaneio">{dados.texto}</pre>
          <a href={dados.link} target="_blank" className={`${btnPrimario} w-full`} data-testid="link-whatsapp">Enviar no WhatsApp</a>
          {dados.grupo ? (
            <button type="button" onClick={() => copiar(true)} className={`${btnSecundario} w-full`}>Copiar e abrir o grupo do técnico</button>
          ) : (
            <button type="button" onClick={() => copiar(false)} className={`${btnSecundario} w-full`}>Copiar texto</button>
          )}
          {copiado && <p className="text-xs text-[var(--positive)]">Copiado! É só colar no grupo.</p>}
        </div>
      )}
      {erro && <p className="mt-2 text-sm text-red-700">{erro}</p>}
    </Card>
  )
}
