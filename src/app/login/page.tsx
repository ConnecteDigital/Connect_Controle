'use client'

import { useActionState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { entrar } from '@/app/actions/auth'
import { btn, Campo, inputCls } from '@/components/ui'

const ETAPAS = [
  { n: '01', t: 'Chamados', d: 'Cada contato registrado por praça e marca, sem duplicar cliente.' },
  { n: '02', t: 'Romaneio', d: 'O serviço vai pronto para o técnico pelo WhatsApp.' },
  { n: '03', t: 'Ordem de serviço', d: 'Valor, pagamento e comissão fechados na hora.' },
  { n: '04', t: 'Painel por praça', d: 'Faturado, ticket e conversão da rede inteira.' },
]

function Marca({ grande }: { grande?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element -- logo da Connect */}
      <img src="/logos/connect.png" alt="" aria-hidden className={`shrink-0 ${grande ? 'size-8' : 'size-7'}`} />
      <span className={`font-bold tracking-[-0.01em] text-white ${grande ? 'text-[16px]' : 'text-[15px]'}`}>Connect Controle</span>
    </div>
  )
}

export default function LoginPage() {
  const [estado, acao, enviando] = useActionState(entrar, undefined)

  return (
    <main className="flex min-h-dvh flex-col bg-bg lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      {/* ------------------------------------------------ marca (celular: faixa compacta) */}
      <section className="bg-[#141210] px-5 pb-7 pt-6 text-white lg:hidden">
        <Marca />
        <p className="mt-3 max-w-sm text-[13px] leading-snug text-ink-soft">
          Chamados, romaneio, OS e painel por praça para a rede de desentupidoras.
        </p>
      </section>

      {/* ------------------------------------------------ marca (desktop: painel) */}
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-white/10 bg-[#141210] px-12 py-10 text-white lg:flex xl:px-16">
        <Marca grande />

        <div className="max-w-[440px]">
          <p className="text-[30px] font-semibold leading-[1.15] tracking-[-0.025em]">
            O atendimento da rede, do primeiro contato à ordem de serviço.
          </p>
          <p className="mt-4 text-[14px] leading-relaxed text-ink-soft">
            Um só lugar para as atendentes registrarem chamados, mandarem o romaneio ao técnico e fecharem a OS — e para a
            gestão acompanhar cada praça.
          </p>

          <ol className="mt-9 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {ETAPAS.map((e) => (
              <li key={e.n} className="border-t border-white/10 pt-3">
                <p className="flex items-baseline gap-2 text-[13px] font-semibold">
                  <span className="num font-mono text-[11px] font-medium text-primary">{e.n}</span>{e.t}
                </p>
                <p className="mt-1 text-[12.5px] leading-snug text-ink-soft">{e.d}</p>
              </li>
            ))}
          </ol>
        </div>

        <p className="text-[11.5px] text-ink-soft">Acesso restrito à equipe da rede.</p>
      </section>

      {/* ------------------------------------------------ formulário */}
      <section className="flex flex-1 items-start justify-center px-4 py-8 sm:items-center sm:px-6 lg:py-10">
        <form action={acao} className="w-full max-w-[380px] rounded-xl border border-line bg-surface p-6 sm:p-7">
          <h1 className="text-[20px] font-bold leading-tight tracking-[-0.02em]">Entrar</h1>
          <p className="mt-1 text-[13px] text-soft">Use o e-mail e a senha da sua conta.</p>

          <div className="mt-6 flex flex-col gap-4">
            <Campo label="E-mail">
              <input name="email" type="email" inputMode="email" autoComplete="username" required autoFocus
                placeholder="voce@empresa.com.br" className={`${inputCls} h-10`} />
            </Campo>
            <Campo label="Senha">
              <input name="senha" type="password" autoComplete="current-password" required className={`${inputCls} h-10`} />
            </Campo>

            {estado?.erro && (
              <p role="alert"
                className="flex items-start gap-2 rounded-lg border border-negative/30 bg-[color-mix(in_srgb,var(--negative)_8%,transparent)] px-3 py-2 text-[13px] text-negative">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {estado.erro}
              </p>
            )}

            <button type="submit" disabled={enviando} className={`${btn.primario} ${btn.grande} mt-1 w-full`}>
              {enviando ? <><Loader2 size={16} className="animate-spin" /> Entrando…</> : 'Entrar'}
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
