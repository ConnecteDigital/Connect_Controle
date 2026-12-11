'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'motion/react'
import { Check, Loader2 } from 'lucide-react'
import { assinarTermoMulta } from '@/app/actions/multas'
import { cpfValido, mascaraCpf } from '@/lib/domain/multas'
import { QuadroAssinatura } from '@/components/os/QuadroAssinatura'
import { btn, Campo, inputCls } from '@/components/ui'

/** Bloco "Assinar" do termo: nome completo, CPF, assinatura com o dedo e o "li e concordo". */
export function FormTermo({ token, temCpf, nomeCadastro }: { token: string; temCpf: boolean; nomeCadastro: string }) {
  const router = useRouter()
  const [nome, setNome] = useState('')
  const [cpf, setCpf] = useState('')
  const [png, setPng] = useState<string | null>(null)
  const [confirmo, setConfirmo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, start] = useTransition()

  const nomeOk = nome.trim().length >= 5 && /\s/.test(nome.trim())
  const falta = !nomeOk ? 'Informe seu nome completo.' : !cpfValido(cpf) ? 'Confira o seu CPF.' : !png ? 'Faça sua assinatura no quadro.'
    : !confirmo ? 'Marque que leu e concorda com o desconto.' : null

  const enviar = (e: React.FormEvent) => {
    e.preventDefault()
    if (falta) { setErro(falta); return }
    setErro(null)
    start(async () => {
      const r = await assinarTermoMulta(token, nome, cpf, png!)
      if (!r.ok) { setErro(r.erro); return }
      router.refresh()
    })
  }

  return (
    <motion.form onSubmit={enviar} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
      className="mx-auto mt-4 w-full max-w-[840px] rounded-[26px] bg-surface p-5 shadow-sombra sm:p-7 print:hidden">
      <h2 className="font-display text-[22px] font-bold tracking-[-0.02em]">Assinar</h2>
      <p className="mt-1 text-[13px] leading-snug text-soft">
        {nomeCadastro.split(' ')[0]}, confira as multas e os valores acima. Se estiver tudo certo, preencha seus dados e assine no quadro.
      </p>

      <div className="mt-5 grid gap-3.5 sm:grid-cols-[minmax(0,1fr)_220px]">
        <Campo label="Seu nome completo">
          <input className={`${inputCls} h-11 text-[15px]`} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name"
            placeholder="Nome e sobrenome" maxLength={120} disabled={enviando} />
        </Campo>
        <Campo label="Seu CPF" dica={temCpf ? 'Tem que ser o CPF do seu cadastro.' : undefined}>
          <input className={`${inputCls} num h-11 text-[15px]`} value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} inputMode="numeric"
            placeholder="000.000.000-00" maxLength={14} disabled={enviando} />
        </Campo>
      </div>

      <div className="mt-4">
        <p className="mb-1.5 text-[12px] font-medium text-soft">Assinatura</p>
        <QuadroAssinatura aoMudar={setPng} desabilitado={enviando} />
      </div>

      <label className="mt-2 flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-2 p-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
        <input type="checkbox" checked={confirmo} onChange={(e) => setConfirmo(e.target.checked)} disabled={enviando}
          className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
        <span className="text-[13.5px] leading-snug">
          Li o termo, reconheço o valor e autorizo o desconto à vista nas minhas comissões.
        </span>
      </label>

      {erro && <p role="alert" className="mt-3 text-[13px] font-medium text-negative">{erro}</p>}

      <button type="submit" disabled={enviando} className={`${btn.primario} ${btn.grande} mt-4 w-full text-[15px] sm:w-auto`}>
        {enviando ? <><Loader2 size={16} className="animate-spin" /> Assinando…</> : <><Check size={16} strokeWidth={2.6} /> Assinar termo</>}
      </button>
      <p className="mt-3 text-[11.5px] leading-snug text-faint">
        Ao assinar, registramos seu nome, CPF, a data e a hora, o IP e o aparelho usado. Depois você pode baixar o documento em PDF.
      </p>
    </motion.form>
  )
}
