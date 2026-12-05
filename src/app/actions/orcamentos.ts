'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao, NaoAutorizado } from '@/lib/sessao'
import { podeOperar } from '@/lib/permissoes'
import * as db from '@/lib/db/orcamentos'
import { executa, type Resultado } from './resultado'

const CAMINHO = '/orcamentos'

async function operador() {
  const s = await exigeSessao()
  if (!podeOperar(s.profile.papel)) throw new NaoAutorizado('Seu acesso não permite mexer em orçamentos.')
  return s
}

/** Cria (sem id) ou edita um orçamento. */
export async function salvarOrcamento(e: db.OrcamentoEntrada, id?: string): Promise<Resultado<db.Orcamento>> {
  return executa(async () => {
    const s = await operador()
    const o = await db.salvarOrcamento(await createClient(), s.empresa.id, e, id)
    revalidatePath(CAMINHO)
    return o
  })
}

/** Chamado depois de abrir o WhatsApp com o texto: aberto → enviado. */
export async function marcarOrcamentoEnviado(id: string): Promise<Resultado> {
  return executa(async () => {
    await operador()
    await db.marcarEnviado(await createClient(), id)
    revalidatePath(CAMINHO)
    return undefined
  })
}

/** Aprova: o banco cria/vincula o chamado e devolve o id dele. */
export async function aprovarOrcamento(id: string): Promise<Resultado<string>> {
  return executa(async () => {
    await operador()
    const chamadoId = await db.aprovarOrcamento(await createClient(), id)
    revalidatePath(CAMINHO)
    revalidatePath('/chamados')
    return chamadoId
  })
}

export async function desfazerAprovacao(id: string): Promise<Resultado> {
  return executa(async () => {
    await operador()
    await db.desfazerAprovacao(await createClient(), id)
    revalidatePath(CAMINHO)
    revalidatePath('/chamados')
    return undefined
  })
}

export async function recusarOrcamento(id: string, motivo: string | null): Promise<Resultado> {
  return executa(async () => {
    await operador()
    await db.recusarOrcamento(await createClient(), id, motivo)
    revalidatePath(CAMINHO)
    return undefined
  })
}

export async function reabrirOrcamento(id: string, validade: string | null): Promise<Resultado> {
  return executa(async () => {
    await operador()
    await db.reabrirOrcamento(await createClient(), id, validade)
    revalidatePath(CAMINHO)
    return undefined
  })
}

export async function renovarValidadeOrcamento(id: string, validade: string): Promise<Resultado> {
  return executa(async () => {
    await operador()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(validade)) throw new Error('Data inválida.')
    await db.renovarValidade(await createClient(), id, validade)
    revalidatePath(CAMINHO)
    return undefined
  })
}
