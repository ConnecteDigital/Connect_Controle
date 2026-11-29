'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function entrar(_: { erro?: string } | undefined, formData: FormData): Promise<{ erro?: string }> {
  const email = String(formData.get('email') ?? '').trim()
  const senha = String(formData.get('senha') ?? '')
  if (!email || !senha) return { erro: 'Informe e-mail e senha.' }
  const sb = await createClient()
  const { error } = await sb.auth.signInWithPassword({ email, password: senha })
  if (error) return { erro: 'E-mail ou senha incorretos.' }
  redirect('/')
}

export async function sair() {
  const sb = await createClient()
  await sb.auth.signOut()
  redirect('/login')
}
