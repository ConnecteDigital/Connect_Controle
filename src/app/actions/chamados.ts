'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao } from '@/lib/sessao'
import { gravarContexto, gravarTodasMarcas } from '@/lib/contexto'
import { atendePraca, carregarCadastros, cadastrosDoUsuario, contextoValido } from '@/lib/db/cadastros'
import * as db from '@/lib/db/chamados'
import { salvarOs, type OsEntrada } from '@/lib/db/os'
import { ligarUsoIA, type UsoIAEntrada } from '@/lib/db/ia-uso'
import { validaMudanca } from '@/lib/domain/status'
import { linkDaLocalizacao } from '@/lib/domain/romaneio'
import type { Chamado, Contexto, FichaTelefone, NovoChamado, OrdemServico, StatusChamado } from '@/lib/types'
import { executa, type Resultado } from './resultado'

const CAMINHO = '/chamados'

/** Troca praça → site em que a atendente está trabalhando. */
export async function trocarContexto(c: Contexto, todasMarcas?: boolean): Promise<Resultado> {
  return executa(async () => {
    const sessao = await exigeSessao()
    const sb = await createClient()
    const cad = cadastrosDoUsuario(await carregarCadastros(sb), sessao.profile.pracas_permitidas)
    if (!contextoValido(cad, c.praca_id, c.marca_id)) throw new Error('Você não atende essa praça.')
    await gravarContexto(c)
    if (todasMarcas !== undefined) await gravarTodasMarcas(todasMarcas)
    revalidatePath('/', 'layout')
    return undefined
  })
}

/** Ficha pelo telefone: cliente, negativado e chamados recentes em toda a rede. */
export async function fichaPorTelefone(telefone: string): Promise<Resultado<FichaTelefone>> {
  return executa(async () => {
    await exigeSessao()
    return db.buscarPorTelefone(await createClient(), telefone)
  })
}

const ERRO_LOCALIZACAO = 'Localização não reconhecida: cole o link do mapa (Google Maps/WhatsApp) ou as coordenadas, tipo -15.6181, -55.9957.'

export async function criarChamado(novo: NovoChamado, extra: { cpf_cnpj?: string | null; regiao_id?: string | null; localizacao?: string | null; via_ia?: 'gravacao' | 'texto' | 'arquivo' | null; ia_uso?: UsoIAEntrada | null } = {}): Promise<Resultado<Chamado>> {
  return executa(async () => {
    await exigeSessao()
    if (novo.status === 'executado') throw new Error('Para marcar como executado, crie o chamado e preencha a OS.')
    const erro = novo.status && novo.status !== 'chamado' ? validaMudanca('chamado', novo.status, novo) : null
    if (erro) throw new Error(erro)
    const localizacao = extra.localizacao?.trim() ? linkDaLocalizacao(extra.localizacao) : null
    if (extra.localizacao?.trim() && !localizacao) throw new Error(ERRO_LOCALIZACAO)
    const sb = await createClient()
    let ch = await db.criarChamado(sb, novo)
    if (localizacao) ch = await db.atualizarChamado(sb, ch.id, { localizacao })
    // feito com a IA: marca para o gestor acompanhar o uso
    if (extra.via_ia && ['gravacao', 'texto', 'arquivo'].includes(extra.via_ia)) ch = await db.atualizarChamado(sb, ch.id, { via_ia: extra.via_ia })
    await ligarUsoIA(sb, extra.ia_uso, ch.id)
    // zona escolhida na mão (Rio): fica fixa, não recalcula pelo bairro
    if (extra.regiao_id && extra.regiao_id !== ch.regiao_id) {
      ch = await db.atualizarChamado(sb, ch.id, { regiao_id: extra.regiao_id, regiao_manual: true })
    }
    // CPF/CNPJ pedido já no agendamento: fica salvo no cadastro do cliente
    const cpf = extra.cpf_cnpj?.trim()
    if (cpf && ch.cliente_id) {
      const { error } = await sb.from('clientes').update({ cpf_cnpj: cpf }).eq('id', ch.cliente_id)
      if (error) throw new Error(`Chamado ${ch.numero} criado, mas o CPF/CNPJ não foi salvo: ${error.message}`)
      revalidatePath('/clientes')
    }
    revalidatePath(CAMINHO)
    return ch
  })
}

export async function editarChamado(id: string, campos: db.EdicaoChamado): Promise<Resultado<Chamado>> {
  return executa(async () => {
    await exigeSessao()
    const sb = await createClient()
    if (campos.status) {
      const atual = await db.obterChamado(sb, id)
      if (!atual) throw new Error('Chamado não encontrado.')
      const erro = validaMudanca(atual.chamado.status, campos.status, {
        agendado_data: campos.agendado_data ?? atual.chamado.agendado_data,
        motivo_id: campos.motivo_id ?? atual.chamado.motivo_id,
        motivo_obs: campos.motivo_obs ?? atual.chamado.motivo_obs,
      })
      if (erro) throw new Error(erro)
    }
    if ('localizacao' in campos) {
      const bruto = campos.localizacao?.trim()
      campos.localizacao = bruto ? linkDaLocalizacao(bruto) : null
      if (bruto && !campos.localizacao) throw new Error(ERRO_LOCALIZACAO)
    }
    // mexeu em bairro/cidade sem escolher região na mão → banco recalcula
    if (('bairro' in campos || 'cidade' in campos) && !('regiao_id' in campos)) campos.regiao_manual = false
    if ('regiao_id' in campos) campos.regiao_manual = campos.regiao_id !== null
    if ('turno' in campos) campos.turno_manual = campos.turno !== null
    const ch = await db.atualizarChamado(sb, id, campos)
    revalidatePath(CAMINHO)
    revalidatePath(`${CAMINHO}/${id}`)
    return ch
  })
}

/** Técnicos da OS (até 2; com dois o banco refaz a comissão, metade pra cada). */
export async function tecnicosDaOs(chamadoId: string, osId: string, tecnicoId: string | null, tecnico2Id: string | null): Promise<Resultado<null>> {
  return executa(async () => {
    await exigeSessao()
    const sb = await createClient()
    const { error } = await sb.from('ordens_servico').update({ tecnico_id: tecnicoId || null, tecnico2_id: tecnico2Id || null }).eq('id', osId).eq('chamado_id', chamadoId)
    if (error) throw new Error(db.traduzErro(error.message))
    revalidatePath(CAMINHO)
    revalidatePath(`${CAMINHO}/${chamadoId}`)
    return null
  })
}

/** Atalho dos botões do funil (agendar, no local, cancelar...). */
export async function mudarStatus(
  id: string,
  status: Exclude<StatusChamado, 'executado'>,
  dados: Pick<db.EdicaoChamado, 'agendado_data' | 'agendado_hora' | 'tecnico_id' | 'tecnico2_id' | 'motivo_id' | 'motivo_obs' | 'parceiro' | 'valor_orcamento'
    | 'valor_terceirizado' | 'percentual_terceirizado'> = {},
): Promise<Resultado<Chamado>> {
  return editarChamado(id, { ...dados, status })
}

/**
 * Lançou na base errada: muda o chamado de praça/marca (em vez de excluir e
 * lançar de novo). Ganha o número da base nova, a zona é recalculada e o
 * técnico só fica se também atende a base nova. Agendamento e dados ficam.
 */
export async function moverChamado(id: string, destino: Contexto): Promise<Resultado<Chamado>> {
  return executa(async () => {
    const sessao = await exigeSessao()
    const sb = await createClient()
    const cad = cadastrosDoUsuario(await carregarCadastros(sb), sessao.profile.pracas_permitidas)
    if (!contextoValido(cad, destino.praca_id, destino.marca_id)) throw new Error('Você não atende essa base.')
    const atual = await db.obterChamado(sb, id)
    if (!atual) throw new Error('Chamado não encontrado.')
    const c = atual.chamado
    if (atual.os || c.status === 'executado') throw new Error('Chamado que já tem OS não muda de base.')
    if (c.praca_id === destino.praca_id && c.marca_id === destino.marca_id) return c
    const tecnico = cad.tecnicos.find((t) => t.id === c.tecnico_id)
    const campos: db.EdicaoChamado = {
      praca_id: destino.praca_id, marca_id: destino.marca_id, marca_a_confirmar: false,
      regiao_id: null, regiao_manual: false, // o banco acha a zona da base nova pelo bairro
    }
    if (c.tecnico_id && (!tecnico || !atendePraca(tecnico, destino.praca_id))) campos.tecnico_id = null
    const ch = await db.atualizarChamado(sb, id, campos)
    revalidatePath(CAMINHO)
    revalidatePath(`${CAMINHO}/${id}`)
    revalidatePath('/painel')
    return ch
  })
}

export async function excluirChamado(id: string): Promise<Resultado> {
  return executa(async () => {
    await exigeSessao()
    await db.excluirChamado(await createClient(), id)
    revalidatePath(CAMINHO)
    return undefined
  })
}

/** Check do romaneio na lista: marca ou desmarca "enviado no grupo". */
export async function alternarRomaneio(id: string, enviado: boolean): Promise<Resultado> {
  return executa(async () => {
    await exigeSessao()
    const sb = await createClient()
    if (enviado) await db.marcarRomaneioEnviado(sb, id)
    else await db.desmarcarRomaneio(sb, id)
    revalidatePath(CAMINHO)
    return undefined
  })
}

/** Registra que o romaneio foi enviado (o texto já vem montado na tela). */
export async function registrarRomaneio(id: string): Promise<Resultado> {
  return executa(async () => {
    await exigeSessao()
    await db.marcarRomaneioEnviado(await createClient(), id)
    return undefined
  })
}

/** Cria/atualiza a OS; o chamado vira executado. */
export async function salvarOrdemServico(e: OsEntrada, iaUso?: UsoIAEntrada | null): Promise<Resultado<OrdemServico>> {
  return executa(async () => {
    await exigeSessao()
    const sb = await createClient()
    const os = await salvarOs(sb, e)
    // os técnicos escolhidos na OS passam a ser os do chamado (agenda, lista, ranking)
    if (e.tecnico_id !== undefined) {
      await sb.from('chamados').update({ tecnico_id: e.tecnico_id ?? null, tecnico2_id: e.tecnico2_id ?? null }).eq('id', e.chamado_id)
    }
    await ligarUsoIA(sb, iaUso, e.chamado_id)
    revalidatePath(CAMINHO)
    revalidatePath(`${CAMINHO}/${e.chamado_id}`)
    return os
  })
}
