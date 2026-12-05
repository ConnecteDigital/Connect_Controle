'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao } from '@/lib/sessao'
import * as db from '@/lib/db/chamados'
import type { Chamado, Contexto } from '@/lib/types'
import { executa, type Resultado } from './resultado'

/* =====================================================================
   Retorno de serviço: o técnico volta no cliente. Vira um chamado agendado
   marcado como retorno (vai para a agenda e para o romaneio), ligado ao
   serviço original quando ele está no sistema. Só o retorno = concluído
   sem OS e sem valor; com serviço a mais = OS nova normal.
   ===================================================================== */

export interface ServicoParaRetorno {
  id: string
  numero: string
  nome_contato: string | null
  telefone: string | null
  bairro: string | null
  cidade: string | null
  problema: string | null
  praca_id: string
  marca_id: string
  data_contato: string
  status: Chamado['status']
  os_numero: string | null
  os_data: string | null
}

/** Serviços para escolher o original do retorno: nome, telefone, nº do chamado ou da OS. */
export async function buscarParaRetorno(q: string): Promise<Resultado<ServicoParaRetorno[]>> {
  return executa(async () => {
    await exigeSessao()
    const sb = await createClient()
    const b = q.trim().replace(/[%,()]/g, ' ')
    if (b.length < 2) return []
    const dig = b.replace(/\D/g, '')
    const ors = [`nome_contato.ilike.%${b}%`, `numero.ilike.%${b}%`, `bairro.ilike.%${b}%`]
    if (dig.length >= 4) ors.push(`telefone_norm.like.%${dig}%`)
    // nº da OS → chamado
    const { data: porOs } = await sb.from('ordens_servico').select('chamado_id').ilike('numero', `%${b}%`).limit(10)
    if (porOs?.length) ors.push(`id.in.(${porOs.map((o) => o.chamado_id).join(',')})`)
    const { data, error } = await sb.from('chamados')
      .select('id, numero, nome_contato, telefone, bairro, cidade, problema, praca_id, marca_id, data_contato, status, os:ordens_servico(numero, data_execucao)')
      .is('excluido_em', null).eq('retorno', false).or(ors.join(','))
      .order('data_contato', { ascending: false }).limit(20)
    if (error) throw new Error(error.message)
    type Linha = Omit<ServicoParaRetorno, 'os_numero' | 'os_data'> & { os: { numero: string; data_execucao: string }[] | { numero: string; data_execucao: string } | null }
    return (data as unknown as Linha[]).map(({ os, ...c }) => {
      const o = Array.isArray(os) ? os[0] : os
      return { ...c, os_numero: o?.numero ?? null, os_data: o?.data_execucao ?? null }
    })
  })
}

export interface NovoRetorno {
  /** serviço original no sistema */
  origem_id?: string | null
  /** sem serviço no sistema: dados do cliente aqui (praça/marca do contexto) */
  manual?: {
    contexto: Contexto
    nome_contato: string
    telefone: string | null
    logradouro: string | null
    numero_endereco: string | null
    bairro: string | null
    cidade: string | null
    uf: string | null
    problema: string | null
  } | null
  agendado_data: string
  agendado_hora: string | null
  tecnico_id: string | null
  observacoes: string | null
}

export async function lancarRetorno(r: NovoRetorno): Promise<Resultado<Chamado>> {
  return executa(async () => {
    await exigeSessao()
    const sb = await createClient()
    if (!r.agendado_data) throw new Error('Informe a data do retorno.')
    let base: Parameters<typeof db.criarChamado>[1]
    let localizacao: string | null = null
    if (r.origem_id) {
      const o = await db.obterChamado(sb, r.origem_id)
      if (!o) throw new Error('Serviço original não encontrado.')
      const c = o.chamado
      base = {
        praca_id: c.praca_id, marca_id: c.marca_id, cliente_id: c.cliente_id, canal: c.canal,
        nome_contato: c.nome_contato, telefone: c.telefone, cep: c.cep, logradouro: c.logradouro,
        numero_endereco: c.numero_endereco, complemento: c.complemento, bairro: c.bairro, cidade: c.cidade,
        uf: c.uf, referencia: c.referencia, problema: `RETORNO: ${c.problema ?? 'serviço'}`,
      }
      localizacao = c.localizacao ?? null
    } else if (r.manual) {
      const m = r.manual
      if (!m.nome_contato.trim() && !m.telefone) throw new Error('Informe o nome ou o telefone do cliente.')
      base = {
        ...m.contexto, canal: 'whatsapp', nome_contato: m.nome_contato.trim() || null, telefone: m.telefone || null,
        logradouro: m.logradouro, numero_endereco: m.numero_endereco, bairro: m.bairro, cidade: m.cidade, uf: m.uf,
        problema: `RETORNO: ${m.problema?.trim() || 'serviço'}`,
      }
    } else throw new Error('Escolha o serviço do retorno ou preencha os dados do cliente.')

    const ch = await db.criarChamado(sb, {
      ...base, status: 'agendado', agendado_data: r.agendado_data, agendado_hora: r.agendado_hora,
      tecnico_id: r.tecnico_id, observacoes: r.observacoes,
    } as Parameters<typeof db.criarChamado>[1])
    const marcado = await db.atualizarChamado(sb, ch.id, { retorno: true, retorno_de: r.origem_id ?? null, ...(localizacao ? { localizacao } : {}) })
    revalidatePath('/chamados')
    return marcado
  })
}

/** Só o retorno (sem serviço a mais): conclui sem OS e sem valor. */
export async function concluirRetorno(id: string): Promise<Resultado> {
  return executa(async () => {
    await exigeSessao()
    const sb = await createClient()
    const { error } = await sb.from('chamados').update({ status: 'executado' }).eq('id', id).eq('retorno', true)
    if (error) throw new Error(error.message)
    revalidatePath('/chamados')
    return undefined
  })
}

/** Um serviço pelo id (para abrir o "Lançar retorno" já com o original escolhido). */
export async function servicoParaRetorno(id: string): Promise<Resultado<ServicoParaRetorno | null>> {
  return executa(async () => {
    await exigeSessao()
    const sb = await createClient()
    const { data, error } = await sb.from('chamados')
      .select('id, numero, nome_contato, telefone, bairro, cidade, problema, praca_id, marca_id, data_contato, status, os:ordens_servico(numero, data_execucao)')
      .eq('id', id).maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return null
    const { os, ...c } = data as unknown as ServicoParaRetorno & { os: { numero: string; data_execucao: string }[] | { numero: string; data_execucao: string } | null }
    const o = Array.isArray(os) ? os[0] : os
    return { ...c, os_numero: o?.numero ?? null, os_data: o?.data_execucao ?? null }
  })
}
