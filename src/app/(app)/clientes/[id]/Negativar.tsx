'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Ban, Undo2 } from 'lucide-react'
import { negativarCliente } from '@/app/actions/clientes'
import { useToast } from '@/components/Toast'
import { btn, Kbd, textareaCls } from '@/components/ui'

/**
 * Negativar: abre um formulário curto no lugar do botão (motivo + confirmar).
 * Tirar negativação é direto, com "Desfazer" no aviso.
 */
export function Negativar({ id, negativado, motivo }: { id: string; negativado: boolean; motivo: string | null }) {
  const router = useRouter()
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState(motivo ?? '')

  function aplicar(negativar: boolean, m?: string, aviso?: () => void) {
    start(async () => {
      const r = await negativarCliente(id, negativar, m)
      if (!r.ok) {
        toast(r.erro, { tipo: 'erro' })
        return
      }
      setAberto(false)
      aviso?.()
      router.refresh()
    })
  }

  function confirmar() {
    const m = texto.trim()
    if (!m) {
      toast('Escreva o motivo para negativar.', { tipo: 'erro' })
      return
    }
    aplicar(true, m, () => toast('Cliente negativado. O alerta aparece no próximo contato.'))
  }

  if (negativado) {
    return (
      <button type="button" disabled={pendente} className={btn.secundario}
        onClick={() => aplicar(false, undefined, () => toast('Negativação retirada', {
          acao: { label: 'Desfazer', fazer: () => aplicar(true, motivo ?? undefined, () => toast('Negativação restaurada')) },
        }))}>
        <Undo2 size={15} /> {pendente ? 'Salvando…' : 'Tirar negativação'}
      </button>
    )
  }

  if (!aberto) {
    return (
      <button type="button" className={btn.perigo} onClick={() => setAberto(true)}>
        <Ban size={15} /> Negativar cliente
      </button>
    )
  }

  return (
    <form
      className="anim-aparece flex w-full flex-col gap-2 rounded-xl border border-negative/30 bg-surface p-3 sm:w-[340px]"
      onSubmit={(e) => { e.preventDefault(); confirmar() }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.preventDefault(); setAberto(false) }
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); confirmar() }
      }}>
      <label htmlFor={`motivo-neg-${id}`} className="text-[12px] font-semibold text-soft">Motivo da negativação</label>
      <textarea id={`motivo-neg-${id}`} autoFocus rows={3} value={texto} onChange={(e) => setTexto(e.target.value)}
        placeholder="Ex.: não pagou o serviço de 12/10; ameaçou o técnico…" className={textareaCls} />
      <p className="text-[11.5px] text-faint">Quem atender este telefone verá um alerta vermelho com esse motivo.</p>
      <div className="mt-1 flex items-center justify-end gap-2">
        <button type="button" className={btn.fantasma} onClick={() => setAberto(false)} disabled={pendente}>Cancelar</button>
        <button type="submit" disabled={pendente || !texto.trim()}
          className={`${btn.perigo} bg-[color-mix(in_srgb,var(--negative)_10%,transparent)]`}>
          {pendente ? 'Salvando…' : 'Negativar'} <span className="hidden sm:inline"><Kbd>Ctrl ↵</Kbd></span>
        </button>
      </div>
    </form>
  )
}
