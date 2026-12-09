import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { atendePraca, marcasDaPraca } from '@/lib/db/cadastros'
import { ehTerceiros } from '@/lib/domain/tecnicos'
import { listarOrcamentos, obterOrcamento, STATUS_ORCAMENTO, type StatusOrcamento } from '@/lib/db/orcamentos'
import { hojeSP } from '@/lib/domain/periodo'
import { podeOperar, podeVer, telaInicial } from '@/lib/permissoes'
import { TelaOrcamentos } from './TelaOrcamentos'
import { periodoDaUrl } from './comum'

export const metadata = { title: 'Orçamentos' }

export default async function OrcamentosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const { sessao, sb, cad, contexto, praca } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'orcamentos')) redirect(telaInicial(papel))
  if (!contexto || !praca) return null

  const { per, de, ate, label } = periodoDaUrl(sp)
  // atendente: só a linha atual; master pode abrir a praça toda (todas as marcas)
  const podeVerPraca = papel === 'master'
  const escopo = podeVerPraca && sp.escopo === 'praca' ? 'praca' : 'linha'
  const orcamentos = await listarOrcamentos(sb, { praca_id: contexto.praca_id, marca_id: escopo === 'praca' ? null : contexto.marca_id, de, ate })

  // link direto para um orçamento fora do período/linha
  const extra = sp.id && !orcamentos.some((o) => o.id === sp.id) ? await obterOrcamento(sb, sp.id).catch(() => null) : null
  const marcas = marcasDaPraca(cad, contexto.praca_id).map((m) => ({
    id: m.id, nome: m.nome, nome_curto: m.nome_curto,
    telefone: cad.sites.find((s) => s.praca_id === contexto.praca_id && s.marca_id === m.id)?.telefone ?? null,
  }))
  if (extra && !marcas.some((m) => m.id === extra.marca_id)) {
    const m = cad.marcas.find((x) => x.id === extra.marca_id)
    if (m) marcas.push({ id: m.id, nome: m.nome, nome_curto: m.nome_curto, telefone: null })
  }

  // "Gerar orçamento" a partir de um chamado: já vem com cliente e endereço
  const chamadoBase = sp.novo === '1' && sp.chamado && /^[0-9a-f-]{36}$/i.test(sp.chamado)
    ? (await sb.from('chamados').select('id, nome_contato, telefone, logradouro, numero_endereco, complemento, bairro, cidade, problema, tecnico_id, tecnico2_id').eq('id', sp.chamado).maybeSingle()).data
    : null

  return (
    <TelaOrcamentos
      rascunho={chamadoBase ? { chamado_id: chamadoBase.id, nome_contato: chamadoBase.nome_contato, telefone: chamadoBase.telefone, logradouro: chamadoBase.logradouro,
        numero_endereco: chamadoBase.numero_endereco, complemento: chamadoBase.complemento, bairro: chamadoBase.bairro, cidade: chamadoBase.cidade, problema: chamadoBase.problema,
        tecnico_id: chamadoBase.tecnico_id, tecnico2_id: chamadoBase.tecnico2_id } : null}
      orcamentos={orcamentos} extra={extra} per={per} de={de} ate={ate} perLabel={label} hoje={hojeSP()}
      contexto={contexto} pracaNome={praca.nome} uf={praca.uf} marcas={marcas}
      escopo={escopo} podeVerPraca={podeVerPraca} podeEditar={podeOperar(papel)}
      servicos={cad.servicos} problemas={cad.problemas.map((x) => x.nome)}
      tecnicos={cad.tecnicos.filter((t) => atendePraca(t, contexto.praca_id) && !ehTerceiros(t.nome)).map((t) => ({ id: t.id, nome: t.nome }))}
      idInicial={sp.id ?? null}
      statusInicial={STATUS_ORCAMENTO.some((s) => s.v === sp.s) ? (sp.s as StatusOrcamento) : null}
      editorInicial={podeOperar(papel) && sp.novo === '1' ? 'novo' : podeOperar(papel) && sp.editar ? sp.editar : null}
    />
  )
}
