import { cache } from 'react'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { buscarOsPublica } from '@/lib/db/os-virtual'
import { numeroOs } from '@/components/os/DocumentoOS'
import { TelaAssinar } from './TelaAssinar'

/* =====================================================================
   Página pública da OS (sem login): o cliente abre pelo link que recebeu
   no WhatsApp, confere e assina com o dedo. Tudo vem da RPC os_publica
   (só com o token); a assinatura vai pela RPC assinar_os.
   ===================================================================== */

const carregar = cache(async (token: string) => buscarOsPublica(await createClient(), token))

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params
  const os = await carregar(token).catch(() => null)
  return {
    title: { absolute: os ? `Ordem de serviço nº ${numeroOs(os.numero)} · ${os.cabecalho.marca}` : 'Ordem de serviço' },
    robots: { index: false, follow: false },
  }
}

export default async function AssinarPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const os = await carregar(token)
  return <TelaAssinar token={token} os={os} />
}
