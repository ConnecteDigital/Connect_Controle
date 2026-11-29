'use client'

import { useActionState } from 'react'
import { entrar } from '@/app/actions/auth'

export default function LoginPage() {
  const [estado, acao, enviando] = useActionState(entrar, undefined)
  return (
    <main className="min-h-dvh grid place-items-center bg-[var(--sidebar-bg)] p-6">
      <form action={acao} className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-8 flex flex-col gap-4">
        <div className="flex items-center gap-2 font-bold">
          <span className="size-6 rounded-md bg-[var(--primary)]" /> Connect Controle
        </div>
        <label className="flex flex-col gap-1 text-sm">
          E-mail
          <input name="email" type="email" autoComplete="username" required className="rounded-lg border border-[var(--border)] px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Senha
          <input name="senha" type="password" autoComplete="current-password" required className="rounded-lg border border-[var(--border)] px-3 py-2" />
        </label>
        {estado?.erro && <p className="text-sm text-red-600">{estado.erro}</p>}
        <button disabled={enviando} className="rounded-lg bg-[var(--primary)] py-2 font-semibold disabled:opacity-60">
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  )
}
