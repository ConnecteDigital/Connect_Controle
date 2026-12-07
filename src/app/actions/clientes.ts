'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao } from '@/lib/sessao'
import * as db from '@/lib/db/clientes'
import { buscaCep, cepPorEndereco, type EnderecoCep } from '@/lib/domain/cep'
import type { Cliente } from '@/lib/types'
import { executa, type Resultado } from './resultado'

export async function buscarClientes(q: string): Promise<Resultado<Cliente[]>> {
  return executa(async () => {
    await exigeSessao()
    return db.buscarClientes(await createClient(), q)
  })
}

export async function editarCliente(id: string, campos: db.EdicaoCliente): Promise<Resultado<Cliente>> {
  return executa(async () => {
    await exigeSessao()
    const c = await db.atualizarCliente(await createClient(), id, campos)
    revalidatePath('/clientes')
    return c
  })
}

/** Ficha do cliente para o painel da lista (histórico com valores). */
export async function fichaCliente(id: string): Promise<Resultado<db.FichaCliente | null>> {
  return executa(async () => {
    await exigeSessao()
    return db.fichaCliente(await createClient(), id)
  })
}

/** Marca/desmarca cliente negativo (alerta vermelho no próximo contato). */
export async function negativarCliente(id: string, negativado: boolean, motivo?: string): Promise<Resultado<Cliente>> {
  return editarCliente(id, { negativado, motivo_negativo: negativado ? (motivo?.trim() || null) : null })
}

/** CEP → endereço (servidor faz a consulta para não depender do navegador). */
export async function consultarCep(cep: string): Promise<Resultado<EnderecoCep | null>> {
  return executa(async () => {
    await exigeSessao()
    return buscaCep(cep)
  })
}

/** Endereço digitado/ditado sem CEP → CEP pelos Correios (ViaCEP). Só responde quando não há dúvida. */
export async function cepDoEndereco(e: { logradouro: string; numero?: string | null; bairro?: string | null; cidade: string; uf: string }): Promise<Resultado<string | null>> {
  return executa(async () => {
    await exigeSessao()
    return cepPorEndereco(e)
  })
}
