'use client'

import { useState } from 'react'
import { registrarRomaneio } from '@/app/actions/chamados'
import { Send } from 'lucide-react'
import { Card, btnPrimario, btnSecundario } from '@/components/ui'

interface Props {
  chamadoId: string
  enviadoEm: string | null
  destaque: boolean
  texto: string
  link: string
  grupo: string | null
}

/**
 * Romaneio já montado: um clique abre o WhatsApp com o texto pronto (aí é só
 * escolher o grupo). O envio fica registrado no histórico do chamado.
 */
export function Romaneio({ chamadoId, enviadoEm, destaque, texto, link, grupo }: Props) {
  const [enviado, setEnviado] = useState(enviadoEm)
  const [copiado, setCopiado] = useState(false)

  function registrar() {
    setEnviado(new Date().toISOString())
    void registrarRomaneio(chamadoId)
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
      registrar()
      if (grupo) window.open(grupo, '_blank')
    } catch {
      setCopiado(false)
    }
  }

  return (
    <Card titulo="Romaneio" className={destaque && !enviado ? 'ring-2 ring-[var(--primary)]' : ''}>
      <div className="mb-3 rounded-lg rounded-tl-sm border border-line bg-surface-2 px-3 py-2.5 text-[12.5px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid="texto-romaneio">{texto}</div>
      <a href={link} target="_blank" rel="noopener" onClick={registrar} className={`${btnPrimario} h-10 w-full`} data-testid="link-whatsapp">
        <Send size={15} /> Enviar no WhatsApp
      </a>
      <button type="button" onClick={copiar} className={`${btnSecundario} mt-2 h-9 w-full`}>
        {grupo ? 'Copiar e abrir o grupo do técnico' : 'Copiar texto'}
      </button>
      {copiado && <p className="mt-2 text-xs text-[var(--positive)]">Copiado! É só colar no grupo.</p>}
      {enviado && (
        <p className="mt-2 text-xs text-[var(--foreground-soft)]">
          Enviado em {new Date(enviado).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}
        </p>
      )}
    </Card>
  )
}
