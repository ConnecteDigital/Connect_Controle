'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Download, MessageCircle } from 'lucide-react'
import { marcarOrcamentoEnviado } from '@/app/actions/orcamentos'
import { btn } from '@/components/ui'
import { linkWhatsappCliente } from '@/lib/domain/telefone'

/** Topo da página do orçamento em PDF (some na impressão). */
export function BarraOrcamento({ id, numero, telefone, nome, marcarEnviado, voltar }: {
  id: string
  /** "ORC-000123" */
  numero: string
  telefone: string | null
  nome: string | null
  /** ainda "aberto": ao abrir o WhatsApp do cliente, passa para "enviado" */
  marcarEnviado: boolean
  voltar: string
}) {
  const router = useRouter()
  const curto = numero.replace(/^ORC-0*/i, '')
  const texto = `Olá${nome ? `, ${nome.split(' ')[0]}` : ''}! Segue o orçamento nº ${curto} em PDF. Qualquer dúvida é só chamar aqui, e para agendar é só responder.`
  const whatsapp = telefone ? linkWhatsappCliente(telefone, texto) : null

  const abrirWhatsapp = () => {
    if (!whatsapp) return
    window.open(whatsapp, '_blank', 'noopener')
    if (marcarEnviado) void marcarOrcamentoEnviado(id).then(() => router.refresh())
  }

  return (
    <div className="mb-4 flex flex-col gap-3 print:hidden">
      <Link href={voltar} className="inline-flex w-fit items-center gap-1.5 text-[12.5px] text-soft transition-colors hover:text-fg">
        <ArrowLeft size={14} /> Orçamentos
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-bold leading-[1.05] tracking-[-0.035em] sm:text-[32px]">
            Orçamento <span className="num">{curto}</span>
          </h1>
          <p className="mt-1.5 text-[13px] text-soft">
            Clique em <b className="font-semibold text-fg">Baixar PDF</b> e escolha <b className="font-semibold text-fg">Salvar como PDF</b>. Depois é só anexar o arquivo na conversa do cliente.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {whatsapp && (
            <button type="button" onClick={abrirWhatsapp} className={btn.secundario}><MessageCircle size={15} /> Abrir conversa no WhatsApp</button>
          )}
          <button type="button" onClick={() => window.print()} className={btn.primario} data-testid="baixar-pdf"><Download size={15} /> Baixar PDF</button>
        </div>
      </div>
    </div>
  )
}
