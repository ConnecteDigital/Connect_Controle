'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao, NaoAutorizado } from '@/lib/sessao'
import { podeFinanceiro } from '@/lib/permissoes'
import * as db from '@/lib/db/financeiro'
import { executa, type Resultado } from './resultado'

/** Só master e financeiro mexem em dinheiro (o banco confere de novo pela RLS). */
async function exigeFinanceiro() {
  const s = await exigeSessao()
  if (!podeFinanceiro(s.profile.papel)) throw new NaoAutorizado('Só o financeiro ou o master podem fazer isso.')
  return s
}

function revalida() {
  revalidatePath('/financeiro')
  revalidatePath('/comissoes')
}

export async function criarLancamento(e: db.EntradaLancamento): Promise<Resultado<db.Lancamento>> {
  return executa(async () => {
    const s = await exigeFinanceiro()
    const l = await db.criarLancamento(await createClient(), s.profile.empresa_id, e)
    revalida()
    return l
  })
}

export async function editarLancamento(id: string, e: db.EntradaLancamento): Promise<Resultado<db.Lancamento>> {
  return executa(async () => {
    await exigeFinanceiro()
    const l = await db.editarLancamento(await createClient(), id, e)
    revalida()
    return l
  })
}

export async function marcarLancamentoPago(id: string, pagoEm: string): Promise<Resultado> {
  return executa(async () => {
    await exigeFinanceiro()
    await db.mudarStatusLancamento(await createClient(), id, 'pago', pagoEm)
    revalida()
    return undefined
  })
}

export async function desfazerPagamento(id: string): Promise<Resultado> {
  return executa(async () => {
    await exigeFinanceiro()
    await db.mudarStatusLancamento(await createClient(), id, 'pendente')
    revalida()
    return undefined
  })
}

export async function cancelarLancamento(id: string): Promise<Resultado> {
  return executa(async () => {
    await exigeFinanceiro()
    await db.mudarStatusLancamento(await createClient(), id, 'cancelado')
    revalida()
    return undefined
  })
}

/** Marca as OS como pagas e lança a saída no financeiro (RPC pagar_comissoes); desconta os termos de multa marcados. */
export async function pagarComissoes(tecnicoId: string, osIds: string[], data: string, termosMulta: string[] = []): Promise<Resultado<string>> {
  return executa(async () => {
    await exigeFinanceiro()
    const id = await db.pagarComissoes(await createClient(), tecnicoId, osIds, data, termosMulta)
    revalida()
    if (termosMulta.length) revalidatePath('/multas')
    return id
  })
}
