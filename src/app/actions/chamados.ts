'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao } from '@/lib/sessao'
import { gravarContexto } from '@/lib/contexto'
import { carregarCadastros, contextoValido } from '@/lib/db/cadastros'
import * as db from '@/lib/db/chamados'
import { salvarOs, type OsEntrada } from '@/lib/db/os'
import { validaMudanca } from '@/lib/domain/status'
import { montaRomaneio, ROMANEIO_PADRAO } from '@/lib/domain/romaneio'
import { linkWhatsappCompartilhar } from '@/lib/domain/telefone'
import type { Chamado, Contexto, FichaTelefone, NovoChamado, OrdemServico, StatusChamado } from '@/lib/types'
import { executa, type Resultado } from './resultado'

const CAMINHO = '/chamados'

/** Troca praça → site em que a atendente está trabalhando. */
export async function trocarContexto(c: Contexto): Promise<Resultado> {
  return executa(async () => {
    await exigeSessao()
    const sb = await createClient()
    const cad = await carregarCadastros(sb)
    if (!contextoValido(cad, c.praca_id, c.marca_id)) throw new Error('Essa marca não atende nessa praça.')
    await gravarContexto(c)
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

export async function criarChamado(novo: NovoChamado): Promise<Resultado<Chamado>> {
  return executa(async () => {
    await exigeSessao()
    if (novo.status === 'executado') throw new Error('Para marcar como executado, crie o chamado e preencha a OS.')
    const erro = novo.status && novo.status !== 'chamado' ? validaMudanca('chamado', novo.status, novo) : null
    if (erro) throw new Error(erro)
    const ch = await db.criarChamado(await createClient(), novo)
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

/** Atalho dos botões do funil (agendar, no local, cancelar...). */
export async function mudarStatus(
  id: string,
  status: Exclude<StatusChamado, 'executado'>,
  dados: Pick<db.EdicaoChamado, 'agendado_data' | 'agendado_hora' | 'tecnico_id' | 'motivo_id' | 'motivo_obs' | 'parceiro' | 'valor_orcamento'
    | 'valor_terceirizado' | 'percentual_terceirizado'> = {},
): Promise<Resultado<Chamado>> {
  return editarChamado(id, { ...dados, status })
}

export async function excluirChamado(id: string): Promise<Resultado> {
  return executa(async () => {
    await exigeSessao()
    await db.excluirChamado(await createClient(), id)
    revalidatePath(CAMINHO)
    return undefined
  })
}

/**
 * Texto do romaneio pronto + link do WhatsApp. Registra o envio no chamado.
 * Devolve também o link do grupo do técnico (se cadastrado) para a opção
 * "copiar e abrir o grupo".
 */
export async function gerarRomaneio(id: string): Promise<Resultado<{ texto: string; link: string; grupo: string | null }>> {
  return executa(async () => {
    const sessao = await exigeSessao()
    const sb = await createClient()
    const atual = await db.obterChamado(sb, id)
    if (!atual) throw new Error('Chamado não encontrado.')
    const ch = atual.chamado
    if (!ch.agendado_data) throw new Error('Agende o chamado antes de enviar o romaneio.')
    const cad = await carregarCadastros(sb)
    const tecnico = cad.tecnicos.find((t) => t.id === ch.tecnico_id) ?? null
    const texto = montaRomaneio(
      {
        numero: ch.numero,
        marca: cad.marcas.find((m) => m.id === ch.marca_id)?.nome_curto ?? '',
        praca: cad.pracas.find((p) => p.id === ch.praca_id)?.nome ?? '',
        agendado_data: ch.agendado_data,
        agendado_hora: ch.agendado_hora,
        cliente: ch.nome_contato,
        telefone: ch.telefone,
        logradouro: ch.logradouro,
        numero_endereco: ch.numero_endereco,
        complemento: ch.complemento,
        bairro: ch.bairro,
        cidade: ch.cidade,
        uf: ch.uf,
        cep: ch.cep,
        referencia: ch.referencia,
        problema: ch.problema,
        observacoes: ch.observacoes,
        tecnico: tecnico?.nome ?? null,
        atendente: ch.atendente_nome ?? sessao.profile.nome,
      },
      (sessao.empresa.config.romaneio_modelo as string | undefined) || ROMANEIO_PADRAO,
    )
    await db.marcarRomaneioEnviado(sb, id)
    return { texto, link: linkWhatsappCompartilhar(texto), grupo: tecnico?.grupo_whatsapp_url ?? null }
  })
}

/** Cria/atualiza a OS; o chamado vira executado. */
export async function salvarOrdemServico(e: OsEntrada): Promise<Resultado<OrdemServico>> {
  return executa(async () => {
    await exigeSessao()
    const os = await salvarOs(await createClient(), e)
    revalidatePath(CAMINHO)
    revalidatePath(`${CAMINHO}/${e.chamado_id}`)
    return os
  })
}
