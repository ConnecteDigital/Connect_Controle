'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import * as db from '@/lib/db/os-virtual'
import { executa, type Resultado } from './resultado'

/**
 * Assinatura do cliente pelo link público (sem login). Quem garante tudo é
 * a RPC assinar_os: só com o token certo, só uma vez, PNG pequeno.
 */
export async function assinarOrdem(token: string, nome: string, documento: string | null, png: string): Promise<Resultado<{ assinado_em: string }>> {
  return executa(async () => {
    const h = await headers()
    const ip = (h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? '').split(',')[0].trim() || null
    const r = await db.assinarOs(await createClient(), { token, nome, documento, png, ip })
    revalidatePath(`/assinar/${token}`)
    return r
  })
}
