'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao } from '@/lib/sessao'
import * as db from '@/lib/db/tecnicos'
import type { Tecnico } from '@/lib/types'
import { executa, type Resultado } from './resultado'

/** Técnicos: só master (a RLS de tecnicos também exige sou_gestor). */
export async function criarTecnico(d: db.DadosTecnico): Promise<Resultado<Tecnico>> {
  return executa(async () => {
    const s = await exigeSessao({ gestor: true })
    const t = await db.criarTecnico(await createClient(), s.profile.empresa_id, d)
    revalidatePath('/tecnicos')
    revalidatePath('/', 'layout') // a lista de técnicos dos chamados/OS já vem atualizada
    return t
  })
}

export async function editarTecnico(id: string, campos: Partial<db.DadosTecnico>): Promise<Resultado<Tecnico>> {
  return executa(async () => {
    await exigeSessao({ gestor: true })
    const t = await db.atualizarTecnico(await createClient(), id, campos)
    revalidatePath('/tecnicos')
    revalidatePath('/', 'layout') // a lista de técnicos dos chamados/OS já vem atualizada
    return t
  })
}

export async function ultimasOs(tecnicoId: string): Promise<Resultado<db.UltimaOs[]>> {
  return executa(async () => {
    await exigeSessao({ gestor: true })
    return db.ultimasOsDoTecnico(await createClient(), tecnicoId)
  })
}
