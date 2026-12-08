import type { Cadastros } from '@/lib/db/cadastros'
import { nomesTecnicos } from '@/lib/domain/tecnicos'
import type { Chamado, Empresa } from '@/lib/types'
import { montaRomaneio, ROMANEIO_PADRAO } from '@/lib/domain/romaneio'
import { linkWhatsappCompartilhar } from '@/lib/domain/telefone'
import type { GeoChamado } from '@/lib/domain/geo'

export interface RomaneioPronto {
  texto: string
  link: string
  /** link do grupo do técnico, se cadastrado */
  grupo: string | null
}

/** Romaneio do chamado já montado (sem ida ao servidor). */
export function romaneioDoChamado(ch: Chamado, cad: Pick<Cadastros, 'marcas' | 'pracas' | 'tecnicos'> & Partial<Pick<Cadastros, 'regioes'>>, empresa: Empresa, atendente: string, geo?: GeoChamado | null): RomaneioPronto {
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
      localizacao: ch.localizacao,
      problema: ch.problema,
      observacoes: ch.observacoes,
      tecnico: nomesTecnicos(cad.tecnicos, ch.tecnico_id, ch.tecnico2_id),
      atendente: ch.atendente_nome ?? atendente,
      // Rio: a zona vai no topo do romaneio
      zona: ch.regiao_id ? cad.regioes?.find((r) => r.id === ch.regiao_id)?.nome ?? null : null,
    },
    (empresa.config.romaneio_modelo as string | undefined) || ROMANEIO_PADRAO,
    geo,
  )
  return { texto, link: linkWhatsappCompartilhar(texto), grupo: tecnico?.grupo_whatsapp_url ?? null }
}
