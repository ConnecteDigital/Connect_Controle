import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { listarChamados, obterChamado } from '@/lib/db/chamados'
import { hojeSP, lerPeriodo } from '@/lib/domain/periodo'
import { ehSituacao } from '@/lib/domain/situacao'
import { romaneioDoChamado } from '@/lib/romaneio-chamado'
import { geoDoChamado } from '@/lib/geocodificar'
import { podeOperar, podeVer, telaInicial, veRedeToda } from '@/lib/permissoes'
import { basesComCor } from '@/lib/domain/bases'
import { zonasDaPraca } from '@/lib/domain/zonas'
import { ListaChamados } from './ListaChamados'
import type { DadosPeek } from './PeekChamado'

export const metadata = { title: 'Chamados' }

export default async function ChamadosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const { sb, cad, contexto, praca, marca, sessao, todasMarcas } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'chamados')) redirect(telaInicial(papel))
  if (!contexto) return null

  const escolhido = lerPeriodo(sp, 'hoje')
  const intervalo = escolhido.periodo
  const status = ehSituacao(sp.s) ? sp.s : null
  const id = sp.id && /^[0-9a-f-]{36}$/i.test(sp.id) ? sp.id : null

  // gestores (master, coordenadora): escolhem a base aqui mesmo (padrão: a do topo) e veem as duas marcas
  const rede = veRedeToda(papel)
  const pracaSel = !rede ? undefined : sp.praca === 'todas' ? null : cad.pracas.some((x) => x.id === sp.praca) ? sp.praca! : contexto.praca_id
  // marca: a do topo ("Todas" = as duas); gestor ainda pode escolher aqui
  const marcaSel = !rede ? (todasMarcas ? null : undefined)
    : cad.marcas.some((x) => x.id === sp.marca) ? sp.marca! : sp.marca === 'todas' ? null : todasMarcas ? null : contexto.marca_id

  // zonas (Rio): na praça mostrada — a do topo (atendente) ou a escolhida aqui (gestor)
  const zonas = zonasDaPraca(cad.regioes, rede ? pracaSel ?? null : contexto.praca_id)
  const zonaSel = zonas.some((z) => z.id === sp.zona) ? sp.zona! : null
  // praça de várias cidades (ES): filtro e etiqueta por cidade
  const pracaMostrada = rede ? pracaSel ?? null : contexto.praca_id
  const porCidade = !!cad.pracas.find((x) => x.id === pracaMostrada)?.por_cidade
  const cidadeSel = porCidade && sp.cidade?.trim() ? sp.cidade.trim().slice(0, 80) : null

  // período inteiro (para as contagens dos filtros); o status filtra só a lista
  // "Agendado": visitas de hoje em diante (mesmo de contatos de outros dias)
  const [todos, completo, agendadosProximos] = await Promise.all([
    listarChamados(sb, { contexto, praca_id: pracaSel, marca_id: marcaSel, de: intervalo?.inicio, ate: intervalo?.fim, busca: sp.q, limite: rede ? 2000 : 1000 }),
    id ? obterChamado(sb, id) : Promise.resolve(null),
    listarChamados(sb, { contexto, praca_id: pracaSel, marca_id: marcaSel, status: ['agendado'], agendadoDe: hojeSP(), busca: sp.q, limite: 500 }),
  ])

  let detalhe: DadosPeek | null = null
  if (completo) {
    const c = completo.chamado
    // coordenadas pelo endereço digitado (para o link do romaneio): só de quem ainda vai ser atendido
    const aindaVai = !!c.agendado_data || c.status === 'chamado' || c.status === 'orcamento'
    const [cpf, geo] = await Promise.all([
      c.cliente_id
        ? sb.from('clientes').select('cpf_cnpj').eq('id', c.cliente_id).maybeSingle().then((r) => r.data?.cpf_cnpj ?? null)
        : Promise.resolve(null),
      aindaVai && !c.localizacao ? geoDoChamado(sb, c).catch(() => null) : Promise.resolve(null),
    ])
    detalhe = {
      ...completo,
      cliente_cpf: cpf,
      geo,
      podeExcluir: sessao.gestor || c.atendente_id === sessao.userId,
      romaneio: c.agendado_data ? romaneioDoChamado(c, cad, sessao.empresa, sessao.profile.nome, geo) : null,
    }
  }

  return (
    <ListaChamados todos={todos} per={escolhido.chave} de={intervalo?.inicio} ate={intervalo?.fim} periodoLabel={intervalo?.label ?? null} status={status} q={sp.q}
      pracaNome={rede ? (pracaSel ? cad.pracas.find((x) => x.id === pracaSel)?.nome : 'Todas as bases') : praca?.nome}
      marcaNome={rede || todasMarcas ? (marcaSel ? cad.marcas.find((x) => x.id === marcaSel)?.nome : 'todas as marcas') : marca?.nome}
      zonas={zonas} zonaSel={zonaSel} porCidade={porCidade} cidadeSel={cidadeSel} agendadosProximos={agendadosProximos}
      contexto={contexto} retornoInicial={sp.retorno && /^[0-9a-f-]{36}$/i.test(sp.retorno) ? sp.retorno : null}
      rede={rede ? { pracaSel: pracaSel ?? null, marcaSel: marcaSel ?? null, bases: basesComCor(cad.pracas), marcas: cad.marcas.map((m) => ({ id: m.id, nome: m.nome_curto, cor: m.cor })) } : null} cad={cad} detalhe={detalhe} selecionado={detalhe ? id : null}
      destaqueRomaneio={sp.romaneio === '1'} abrirOs={sp.os === '1'} podeOperar={podeOperar(papel)} hoje={hojeSP()} verIa={sessao.gestor} />
  )
}
