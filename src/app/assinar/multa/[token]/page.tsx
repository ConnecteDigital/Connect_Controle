import { cache } from 'react'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { buscarTermoPublico, marcarAberto } from '@/lib/db/multas'
import { numeroTermo } from '@/components/os/DocumentoTermoMulta'
import { TelaTermo } from './TelaTermo'

/* =====================================================================
   Termo de desconto de multa (sem login): o técnico abre pelo link que
   recebeu no WhatsApp, confere e assina com o dedo + CPF. Tudo vem da RPC
   termo_multa_publico (só com o token).
   ===================================================================== */

const carregar = cache(async (token: string) => buscarTermoPublico(await createClient(), token))

/** robôs de prévia de link (WhatsApp, Facebook…) não contam como "aberto" */
const ROBO = /whatsapp|facebookexternalhit|facebot|bot\b|crawler|spider|preview|slurp|curl|python|node-fetch|vercel/i

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params
  const t = await carregar(token).catch(() => null)
  return {
    title: { absolute: t ? `Recibo_multa_${numeroTermo(t.numero)}` : 'Termo de desconto' },
    robots: { index: false, follow: false },
  }
}

export default async function TermoMultaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const termo = await carregar(token)
  if (termo && termo.status === 'aguardando') {
    const h = await headers()
    const ua = h.get('user-agent') ?? ''
    if (ua && !ROBO.test(ua)) {
      const ip = (h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? '').split(',')[0].trim() || null
      await marcarAberto(await createClient(), token, ip, ua.slice(0, 300)).catch(() => {})
    }
  }
  return <TelaTermo token={token} termo={termo} />
}
