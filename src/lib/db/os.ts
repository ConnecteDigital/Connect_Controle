import type { SupabaseClient } from '@supabase/supabase-js'
import type { OrdemServico, PagamentoLinha } from '@/lib/types'
import { traduzErro } from './chamados'

export interface ItemOsEntrada {
  servico_id?: string | null
  descricao: string
  quantidade: number
  unidade: string
  valor_unitario: number
}

export interface OsEntrada {
  chamado_id: string
  data_execucao?: string
  tecnico_id?: string | null
  /** serviço dividido: o outro técnico (metade do total pra cada) */
  tecnico2_id?: string | null
  desconto?: number
  pagamentos?: PagamentoLinha[]
  /** sem linhas de pagamento: 'pago' ou 'pendente' */
  status_pagamento?: 'pago' | 'pendente'
  garantia?: string | null
  observacoes?: string | null
  equipe?: string | null
  dados_pagamento?: string | null
  /** serviço terceirizado: quem fez, quanto ficou com ele e aluguel de máquina */
  terceiro_nome?: string | null
  terceiro_valor?: number | null
  aluguel_maquina?: number | null
  itens: ItemOsEntrada[]
}

export function validaOs(e: OsEntrada): string | null {
  if (!e.itens.length) return 'Adicione pelo menos um serviço.'
  for (const i of e.itens) {
    if (!i.descricao.trim()) return 'Todo serviço precisa de descrição.'
    if (!(i.quantidade > 0)) return 'Quantidade precisa ser maior que zero.'
    if (i.valor_unitario < 0) return 'Valor não pode ser negativo.'
  }
  if ((e.desconto ?? 0) < 0) return 'Desconto não pode ser negativo.'
  const subtotal = e.itens.reduce((s, i) => s + i.quantidade * i.valor_unitario, 0)
  if ((e.desconto ?? 0) > subtotal) return 'Desconto maior que o valor dos serviços.'
  if ((e.terceiro_valor ?? 0) < 0 || (e.aluguel_maquina ?? 0) < 0) return 'Valor do terceirizado não pode ser negativo.'
  for (const p of e.pagamentos ?? []) {
    if (!(p.valor > 0)) return 'Pagamento com valor inválido.'
    if (p.pendente && !/^\d{4}-\d{2}-\d{2}$/.test(p.vencimento ?? '')) return 'Informe a data de vencimento da parte a receber.'
  }
  return null
}

/**
 * Cria ou atualiza a OS do chamado e troca os itens. O banco calcula
 * subtotal, total, status de pagamento e comissão, e marca o chamado
 * como executado.
 */
export async function salvarOs(sb: SupabaseClient, e: OsEntrada): Promise<OrdemServico> {
  const erro = validaOs(e)
  if (erro) throw new Error(erro)

  const cabecalho = {
    chamado_id: e.chamado_id,
    data_execucao: e.data_execucao,
    tecnico_id: e.tecnico_id ?? null,
    ...(e.tecnico2_id !== undefined ? { tecnico2_id: e.tecnico2_id || null } : {}),
    desconto: e.desconto ?? 0,
    pagamentos: e.pagamentos ?? [],
    // OS sem valor (cortesia, retorno): nada a receber, já fica quitada
    status_pagamento: e.pagamentos?.length ? 'pendente'
      : e.itens.reduce((s, i) => s + i.quantidade * i.valor_unitario, 0) - (e.desconto ?? 0) <= 0 ? 'pago'
      : (e.status_pagamento ?? 'pendente'),
    garantia: e.garantia ?? null,
    observacoes: e.observacoes ?? null,
    equipe: e.equipe ?? null,
    dados_pagamento: e.dados_pagamento ?? null,
    ...(e.terceiro_valor !== undefined || e.aluguel_maquina !== undefined || e.terceiro_nome !== undefined
      ? {
          terceiro_nome: e.terceiro_nome?.trim() || null,
          terceiro_valor: e.terceiro_valor ?? null,
          aluguel_maquina: e.aluguel_maquina ?? null,
        }
      : {}),
  }

  const { data: existente } = await sb.from('ordens_servico').select('id').eq('chamado_id', e.chamado_id).maybeSingle()

  let osId: string
  if (existente) {
    const { error } = await sb.from('ordens_servico').update(cabecalho).eq('id', existente.id)
    if (error) throw new Error(traduzErro(error.message))
    osId = existente.id
    const { error: delErr } = await sb.from('os_itens').delete().eq('os_id', osId)
    if (delErr) throw new Error(delErr.message)
  } else {
    const { data, error } = await sb.from('ordens_servico').insert(cabecalho).select('id').single()
    if (error) throw new Error(traduzErro(error.message))
    osId = data.id
  }

  const { error: itensErr } = await sb.from('os_itens').insert(
    e.itens.map((i, ordem) => ({
      os_id: osId,
      servico_id: i.servico_id ?? null,
      descricao: i.descricao.trim(),
      quantidade: i.quantidade,
      unidade: i.unidade || 'UN',
      valor_unitario: i.valor_unitario,
      ordem,
    })),
  )
  if (itensErr) throw new Error(itensErr.message)

  const { data: final, error: finalErr } = await sb.from('ordens_servico').select('*').eq('id', osId).single()
  if (finalErr) throw new Error(finalErr.message)
  return final as OrdemServico
}
