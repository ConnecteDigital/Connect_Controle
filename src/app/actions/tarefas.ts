'use server'

import { createClient } from '@/lib/supabase/server'
import { exigeSessao } from '@/lib/sessao'
import { carregarCadastros } from '@/lib/db/cadastros'
import { romaneioDoChamado, type RomaneioPronto } from '@/lib/romaneio-chamado'
import type { Chamado } from '@/lib/types'
import { hojeSP } from '@/lib/domain/periodo'
import { executa, type Resultado } from './resultado'

/**
 * Tarefas da equipe: enviar o romaneio no grupo do técnico.
 * Toda visita agendada (de hoje em diante) sem romaneio enviado é uma
 * tarefa pendente; quando a atendente envia ou copia o romaneio no chamado,
 * ela vira concluída. Vem direto dos chamados — não há tabela de tarefas.
 * Mostra as bases que o usuário enxerga (a RLS decide).
 */
export interface Tarefa {
  id: string
  numero: string
  nome_contato: string | null
  bairro: string | null
  cidade: string | null
  praca_id: string
  marca_id: string
  agendado_data: string
  agendado_hora: string | null
  atendente_nome: string | null
  romaneio_enviado_em: string | null
  /** romaneio pronto (só nas pendentes): enviar/copiar direto da lista */
  romaneio?: RomaneioPronto | null
}

export interface Tarefas {
  pendentes: Tarefa[]
  /** romaneios enviados hoje */
  feitas: Tarefa[]
}

const CAMPOS = 'id, numero, nome_contato, bairro, cidade, praca_id, marca_id, agendado_data, agendado_hora, atendente_nome, romaneio_enviado_em'

export async function listarTarefas(): Promise<Resultado<Tarefas>> {
  return executa(async () => {
    const sessao = await exigeSessao()
    const sb = await createClient()
    const hoje = hojeSP()
    const inicioHoje = new Date(`${hoje}T00:00:00-03:00`).toISOString()
    const [p, f] = await Promise.all([
      sb.from('chamados').select('*')
        .eq('status', 'agendado').is('excluido_em', null).is('romaneio_enviado_em', null)
        .gte('agendado_data', hoje)
        .order('agendado_data').order('agendado_hora', { nullsFirst: false }).limit(200),
      sb.from('chamados').select(CAMPOS)
        .is('excluido_em', null).gte('romaneio_enviado_em', inicioHoje)
        .order('romaneio_enviado_em', { ascending: false }).limit(50),
    ])
    if (p.error) throw new Error(p.error.message)
    if (f.error) throw new Error(f.error.message)
    const pendentesCompletos = (p.data ?? []) as Chamado[]
    const cad = pendentesCompletos.length ? await carregarCadastros(sb) : null
    const pendentes: Tarefa[] = pendentesCompletos.map((c) => ({
      id: c.id, numero: c.numero, nome_contato: c.nome_contato, bairro: c.bairro, cidade: c.cidade,
      praca_id: c.praca_id, marca_id: c.marca_id, agendado_data: c.agendado_data!, agendado_hora: c.agendado_hora,
      atendente_nome: c.atendente_nome, romaneio_enviado_em: c.romaneio_enviado_em,
      romaneio: cad ? romaneioDoChamado(c, cad, sessao.empresa, sessao.profile.nome) : null,
    }))
    return { pendentes, feitas: (f.data ?? []) as Tarefa[] }
  })
}
