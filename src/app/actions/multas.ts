'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao, NaoAutorizado } from '@/lib/sessao'
import { podeMultas } from '@/lib/permissoes'
import { hojeSP } from '@/lib/domain/periodo'
import * as db from '@/lib/db/multas'
import { executa, type Resultado } from './resultado'

/** Multas: master ou quem cuida da frota (a RLS confere de novo). */
async function exigeFrota() {
  const s = await exigeSessao()
  if (!podeMultas(s.profile)) throw new NaoAutorizado('Só quem cuida da frota pode mexer nas multas.')
  return s
}

export async function salvarMulta(id: string | null, m: db.MultaEntrada): Promise<Resultado<string>> {
  return executa(async () => {
    const s = await exigeFrota()
    const r = await db.salvarMulta(await createClient(), s.profile.empresa_id, id, m, hojeSP(), s.userId)
    revalidatePath('/multas')
    return r
  })
}

export async function excluirMulta(id: string): Promise<Resultado> {
  return executa(async () => {
    await exigeFrota()
    await db.excluirMulta(await createClient(), id)
    revalidatePath('/multas')
    return undefined
  })
}

export async function salvarViatura(id: string | null, v: db.ViaturaEntrada): Promise<Resultado<string>> {
  return executa(async () => {
    const s = await exigeFrota()
    const r = await db.salvarViatura(await createClient(), s.profile.empresa_id, id, v)
    revalidatePath('/multas')
    return r
  })
}

export async function gerarTermo(tecnicoId: string, multas: string[]): Promise<Resultado<{ id: string; numero: number; token: string; total: number }>> {
  return executa(async () => {
    await exigeFrota()
    const r = await db.gerarTermo(await createClient(), tecnicoId, multas)
    revalidatePath('/multas')
    return r
  })
}

export async function cancelarTermo(termoId: string, motivo: string | null): Promise<Resultado> {
  return executa(async () => {
    await exigeFrota()
    await db.cancelarTermo(await createClient(), termoId, motivo)
    revalidatePath('/multas')
    return undefined
  })
}

/** Link copiado ou mandado no WhatsApp: entra na trilha de auditoria. */
export async function registrarEnvio(termoId: string): Promise<Resultado> {
  return executa(async () => {
    await exigeFrota()
    await db.registrarEnvio(await createClient(), termoId)
    revalidatePath('/multas')
    return undefined
  })
}

/** Assinatura do técnico pelo link público (sem login). */
export async function assinarTermoMulta(token: string, nome: string, cpf: string, png: string): Promise<Resultado<{ assinado_em: string }>> {
  return executa(async () => {
    const h = await headers()
    const ip = (h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? '').split(',')[0].trim() || null
    const ua = h.get('user-agent')?.slice(0, 300) ?? null
    const r = await db.assinarTermo(await createClient(), { token, nome, cpf, png, ip, ua })
    revalidatePath(`/assinar/multa/${token}`)
    revalidatePath('/multas')
    return r
  })
}
