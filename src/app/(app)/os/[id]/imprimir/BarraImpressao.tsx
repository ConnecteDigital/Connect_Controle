'use client'

import Link from 'next/link'
import { ArrowLeft, Check, Clock, Link2, MessageCircle, Printer } from 'lucide-react'
import { useToast } from '@/components/Toast'
import { btn } from '@/components/ui'
import { linkAssinatura, textoWhatsappAssinatura } from '@/lib/domain/os-link'
import { linkWhatsappCliente } from '@/lib/domain/telefone'

/** Topo da página de impressão (some na impressão). */
export function BarraImpressao({ token, numero, telefone, assinadaEm, voltar }: {
  token: string
  /** "OS-000843" */
  numero: string
  /** telefone do cliente (para mandar o link no WhatsApp) */
  telefone: string | null
  /** já formatado ("30/11/2026 às 14:32") ou null */
  assinadaEm: string | null
  voltar: string
}) {
  const toast = useToast()

  const copiar = async () => {
    const link = linkAssinatura(token)
    try {
      await navigator.clipboard.writeText(link)
      toast('Link de assinatura copiado')
    } catch {
      window.prompt('Copie o link de assinatura:', link)
    }
  }
  const whatsapp = () => {
    const url = telefone ? linkWhatsappCliente(telefone, textoWhatsappAssinatura(numero, linkAssinatura(token))) : null
    if (url) window.open(url, '_blank', 'noopener')
  }

  return (
    <div className="mb-4 flex flex-col gap-3 print:hidden">
      <Link href={voltar} className="inline-flex w-fit items-center gap-1.5 text-[12.5px] text-soft transition-colors hover:text-fg">
        <ArrowLeft size={14} /> Ordens de serviço
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-bold leading-[1.05] tracking-[-0.035em] sm:text-[32px]">
            OS <span className="num">{numero.replace(/^OS-/, '')}</span>
          </h1>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-[13px] text-soft">
            {assinadaEm
              ? <><Check size={14} className="text-positive" strokeWidth={2.6} /> Assinada pelo cliente em <span className="num">{assinadaEm}</span></>
              : <><Clock size={14} /> Aguardando assinatura do cliente</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!assinadaEm && telefone && (
            <button type="button" onClick={whatsapp} className={btn.secundario}><MessageCircle size={15} /> Enviar no WhatsApp</button>
          )}
          <button type="button" onClick={copiar} className={btn.secundario}><Link2 size={15} /> Copiar link de assinatura</button>
          <button type="button" onClick={() => window.print()} className={btn.primario}><Printer size={15} /> Imprimir / salvar PDF</button>
        </div>
      </div>
    </div>
  )
}
