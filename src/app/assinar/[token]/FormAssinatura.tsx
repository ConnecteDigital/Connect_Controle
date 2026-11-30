'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'motion/react'
import { Check, Download, Loader2 } from 'lucide-react'
import { assinarOrdem } from '@/app/actions/os-virtual'
import { QuadroAssinatura } from '@/components/os/QuadroAssinatura'
import { btn, Campo, inputCls } from '@/components/ui'

type Assinar = typeof assinarOrdem

/** "12345678900" → "123.456.789-00"; 14 dígitos → CNPJ. Aceita outra coisa como veio. */
function mascaraDocumento(v: string): string {
  const d = v.replace(/\D/g, '')
  if (/[^\d.\-/\s]/.test(v)) return v.slice(0, 30)
  if (d.length <= 11) {
    return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2')
  }
  return d.slice(0, 14)
    .replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d{1,2})$/, '$1-$2')
}

/**
 * Bloco "Assinar" da página pública. `acao` vem por prop para a prévia
 * poder simular sem banco.
 */
export function FormAssinatura({ token, acao = assinarOrdem }: { token: string; acao?: Assinar }) {
  const router = useRouter()
  const [nome, setNome] = useState('')
  const [doc, setDoc] = useState('')
  const [png, setPng] = useState<string | null>(null)
  const [confirmo, setConfirmo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, start] = useTransition()

  const falta = nome.trim().length < 3 ? 'Informe seu nome completo.' : !png ? 'Faça sua assinatura no quadro.' : !confirmo ? 'Marque a confirmação.' : null

  const enviar = (e: React.FormEvent) => {
    e.preventDefault()
    if (falta) { setErro(falta); return }
    setErro(null)
    start(async () => {
      const r = await acao(token, nome, doc.trim() || null, png!)
      if (!r.ok) { setErro(r.erro); return }
      router.refresh()
    })
  }

  return (
    <motion.form onSubmit={enviar} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
      className="mx-auto mt-4 w-full max-w-[840px] rounded-[26px] bg-surface p-5 shadow-sombra sm:p-7 print:hidden">
      <h2 className="font-display text-[22px] font-bold tracking-[-0.02em]">Assinar</h2>
      <p className="mt-1 text-[13px] leading-snug text-soft">Confira os serviços acima. Se estiver tudo certo, preencha seu nome e assine no quadro.</p>

      <div className="mt-5 grid gap-3.5 sm:grid-cols-[minmax(0,1fr)_220px]">
        <Campo label="Nome completo">
          <input className={`${inputCls} h-11 text-[15px]`} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name"
            placeholder="Quem está assinando" maxLength={120} disabled={enviando} />
        </Campo>
        <Campo label="CPF ou CNPJ (opcional)">
          <input className={`${inputCls} num h-11 text-[15px]`} value={doc} onChange={(e) => setDoc(mascaraDocumento(e.target.value))} inputMode="numeric"
            placeholder="000.000.000-00" maxLength={30} disabled={enviando} />
        </Campo>
      </div>

      <div className="mt-4">
        <p className="mb-1.5 text-[12px] font-medium text-soft">Assinatura</p>
        <QuadroAssinatura aoMudar={setPng} desabilitado={enviando} />
      </div>

      <label className="mt-2 flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-2 p-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
        <input type="checkbox" checked={confirmo} onChange={(e) => setConfirmo(e.target.checked)} disabled={enviando}
          className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
        <span className="text-[13.5px] leading-snug">Confirmo que o serviço descrito foi realizado.</span>
      </label>

      {erro && <p role="alert" className="mt-3 text-[13px] font-medium text-negative">{erro}</p>}

      <button type="submit" disabled={enviando} className={`${btn.primario} ${btn.grande} mt-4 w-full text-[15px] sm:w-auto`}>
        {enviando ? <><Loader2 size={16} className="animate-spin" /> Assinando…</> : <><Check size={16} strokeWidth={2.6} /> Assinar ordem de serviço</>}
      </button>
      <p className="mt-3 text-[11.5px] leading-snug text-faint">
        Ao assinar, registramos seu nome, a data e a hora. Depois você pode baixar o documento em PDF.
      </p>
    </motion.form>
  )
}

/** "Baixar PDF" = imprimir → salvar como PDF (o navegador oferece). */
export function BotaoPdf({ className = '' }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={`${btn.primario} ${className}`}>
      <Download size={16} /> Baixar PDF
    </button>
  )
}
