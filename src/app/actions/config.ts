'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao } from '@/lib/sessao'
import * as db from '@/lib/db/config'
import type { HorarioComercial, Marca, Papel, Praca, Site } from '@/lib/types'
import { executa, type Resultado } from './resultado'

/* Tudo aqui é de master; a RLS confere de novo no banco. */

export async function editarUsuario(id: string, campos: Partial<{ nome: string; papel: Papel; ativo: boolean }>): Promise<Resultado> {
  return executa(async () => {
    const s = await exigeSessao({ gestor: true })
    if (id === s.userId && (campos.ativo === false || (campos.papel && campos.papel !== 'master'))) {
      throw new Error('Você não pode tirar o seu próprio acesso de master.')
    }
    await db.atualizarUsuario(await createClient(), id, campos)
    revalidatePath('/configuracoes')
    return undefined
  })
}

export async function vincularUsuario(email: string, nome: string, papel: Papel): Promise<Resultado<string>> {
  return executa(async () => {
    await exigeSessao({ gestor: true })
    const id = await db.vincularUsuario(await createClient(), email, nome, papel)
    revalidatePath('/configuracoes')
    return id
  })
}

export async function editarMarca(id: string, campos: Partial<Pick<Marca, 'nome' | 'nome_curto' | 'cor'>>): Promise<Resultado> {
  return executa(async () => {
    await exigeSessao({ gestor: true })
    await db.atualizarMarca(await createClient(), id, campos)
    revalidatePath('/', 'layout') // nome da marca aparece no seletor do topo
    return undefined
  })
}

export async function editarPraca(id: string, campos: Partial<Pick<Praca, 'nome' | 'uf' | 'cidades'>>): Promise<Resultado> {
  return executa(async () => {
    await exigeSessao({ gestor: true })
    await db.atualizarPraca(await createClient(), id, campos)
    revalidatePath('/', 'layout')
    return undefined
  })
}

export async function editarSite(id: string, campos: Partial<Pick<Site, 'telefone' | 'url' | 'ativo'>>): Promise<Resultado> {
  return executa(async () => {
    await exigeSessao({ gestor: true })
    await db.atualizarSite(await createClient(), id, campos)
    revalidatePath('/', 'layout')
    return undefined
  })
}

/** Um campo do cabeçalho da OS do site (razão social, CNPJ...). */
export async function editarDadosOs(id: string, campo: db.CampoDadosOs, valor: string): Promise<Resultado> {
  return executa(async () => {
    await exigeSessao({ gestor: true })
    await db.atualizarDadosOs(await createClient(), id, campo, valor)
    revalidatePath('/configuracoes')
    return undefined
  })
}

/** Horário comercial (define o turno automático do chamado). */
export async function salvarHorario(h: HorarioComercial): Promise<Resultado> {
  return executa(async () => {
    const s = await exigeSessao({ gestor: true })
    const limpo: HorarioComercial = { dias: [...new Set(h.dias)].sort((a, b) => a - b), inicio: h.inicio.slice(0, 5), fim: h.fim.slice(0, 5) }
    const erro = db.validaHorario(limpo)
    if (erro) throw new Error(erro)
    await db.salvarConfig(await createClient(), s.profile.empresa_id, { horario_comercial: limpo })
    revalidatePath('/', 'layout')
    return undefined
  })
}

/** Modelo do romaneio. Texto vazio volta para o padrão. */
export async function salvarModeloRomaneio(modelo: string): Promise<Resultado> {
  return executa(async () => {
    const s = await exigeSessao({ gestor: true })
    const t = modelo.replace(/\r\n/g, '\n').trim()
    if (t.length > 2000) throw new Error('O modelo está muito longo (máx. 2000 caracteres).')
    await db.salvarConfig(await createClient(), s.profile.empresa_id, { romaneio_modelo: t || undefined })
    revalidatePath('/', 'layout')
    return undefined
  })
}
