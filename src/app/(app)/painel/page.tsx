import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { podeVer, telaInicial, veRedeToda } from '@/lib/permissoes'
import {
  faturadoPorDia, periodoComparacao, ranking, resumoPracas, somaDias, totalGeral, type FiltroPainel,
} from '@/lib/db/painel'
import { hojeSP, lerPeriodo } from '@/lib/domain/periodo'
import { dataBR } from '@/lib/domain/formato'
import { Painel, type VisitaHoje } from './Painel'
import { ddmm } from './formato'

export const metadata: Metadata = { title: 'Painel' }

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null

/**
 * Painel: master/financeiro/visualizador veem a rede toda (um container por
 * praça, SOS e Rápido dentro, filtro de marca e de praça na URL);
 * atendente vê só a praça E a marca em que está trabalhando.
 */
export default async function PainelPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sb, sessao, cad, contexto, praca, marca } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'painel')) redirect(telaInicial(papel))

  const rede = veRedeToda(papel)
  const escolhido = lerPeriodo(sp, 'hoje', { permitidos: ['hoje', 'ontem', 'semana', 'mes', 'mes_passado', 'ano', 'ano_passado'], maxDias: 366 })
  const per = escolhido.chave
  const intervalo = escolhido.periodo!
  const hoje = hojeSP()

  // rede: marca e praça opcionais pela URL; atendente: travado na linha dela
  const marcaSel = rede ? cad.marcas.find((m) => m.id === um(sp.m))?.id ?? null : contexto?.marca_id ?? null
  const pracaSel = rede ? cad.pracasTodas.find((p) => p.id === um(sp.praca))?.id ?? null : contexto?.praca_id ?? null

  // containers: todas as praças (o filtro de praça só destaca e detalha)
  const fRede: FiltroPainel = { inicio: intervalo.inicio, fim: intervalo.fim, marca_id: marcaSel, praca_id: rede ? null : pracaSel }
  // KPIs/gráfico/rankings: com a praça escolhida
  const fSel: FiltroPainel = { ...fRede, praca_id: pracaSel }

  // gráfico: o período até hoje; se der menos de 7 dias (hoje, ontem, começo da semana) → últimos 14 dias
  const variosDias = intervalo.inicio !== intervalo.fim
  const fimSerie = intervalo.fim > hoje ? hoje : intervalo.fim
  const serieCurta = somaDias(intervalo.inicio, 6) > fimSerie
  const fSerie: FiltroPainel = { ...fSel, inicio: serieCurta ? somaDias(fimSerie, -13) : intervalo.inicio, fim: fimSerie }
  const cmp = periodoComparacao(per, intervalo.inicio, intervalo.fim, hoje)

  // "Hoje × ontem" (só no período Hoje): a rede inteira de ontem, por praça
  const ontem = somaDias(hoje, -1)
  // visitas já marcadas para amanhã (bloco "Amanhã"), por base — junto com o resto
  const amanha = somaDias(hoje, 1)
  let qAmanha = sb.from('chamados').select('praca_id, marca_id, agendado_hora, tecnico_id')
    .eq('status', 'agendado').eq('agendado_data', amanha).is('excluido_em', null).limit(2000)
  if (marcaSel) qAmanha = qAmanha.eq('marca_id', marcaSel)
  if (!rede && pracaSel) qAmanha = qAmanha.eq('praca_id', pracaSel)
  // visitas marcadas para hoje (bloco "Hoje"), em qualquer situação
  let qHoje = sb.from('chamados').select('praca_id, marca_id, status, agendado_hora, tecnico_id')
    .eq('agendado_data', hoje).is('excluido_em', null).limit(2000)
  if (marcaSel) qHoje = qHoje.eq('marca_id', marcaSel)
  if (!rede && pracaSel) qHoje = qHoje.eq('praca_id', pracaSel)
  const [linhas, anteriores, serie, rkAtendente, rkTecnico, rkPraca, rkServico, linhasOntem, resAmanha, resHoje] = await Promise.all([
    resumoPracas(sb, fRede),
    resumoPracas(sb, { ...fSel, inicio: cmp.inicio, fim: cmp.fim }).catch(() => null),
    // partes secundárias: se uma falhar, o painel abre sem ela em vez de dar erro
    faturadoPorDia(sb, fSerie).catch(() => null),
    ranking(sb, 'atendente', fSel).catch(() => []),
    ranking(sb, 'tecnico', fSel).catch(() => []),
    rede ? ranking(sb, 'praca', { ...fSel, praca_id: null }).catch(() => []) : Promise.resolve([]),
    ranking(sb, 'servico', fSel).catch(() => []),
    per === 'hoje' ? resumoPracas(sb, { ...fRede, inicio: ontem, fim: ontem }).catch(() => null) : Promise.resolve(null),
    qAmanha,
    qHoje,
  ])
  const visitasAmanha = resAmanha.data ?? []
  const ant = anteriores ? totalGeral(anteriores) : null

  return (
    <Painel
      base="/painel"
      rede={rede}
      per={per}
      inicio={intervalo.inicio}
      fim={intervalo.fim}
      marcaSel={rede ? marcaSel : null}
      pracaSel={rede ? pracaSel : null}
      periodoLabel={intervalo.label}
      datas={variosDias ? `${ddmm(intervalo.inicio)} – ${ddmm(intervalo.fim)}` : dataBR(intervalo.inicio)}
      linhaNome={rede ? undefined : [praca?.nome, marca?.nome_curto ?? marca?.nome].filter(Boolean).join(' · ')}
      marcas={cad.marcas.map((m) => ({ id: m.id, nome: m.nome_curto ?? m.nome, cor: m.cor }))}
      pracas={cad.pracasTodas.map((p) => ({ id: p.id, nome: p.nome, uf: p.uf }))}
      linhas={linhas}
      anterior={ant ? { chamados: ant.chamados, executados: ant.os_qtd, faturado: ant.faturado } : null}
      comparaLabel={cmp.label}
      serie={serie ?? []}
      serieLabel={serieCurta ? 'Últimos 14 dias' : intervalo.label}
      ontem={linhasOntem}
      agendaHoje={{ data: hoje, visitas: (resHoje.data ?? []) as VisitaHoje[] }}
      amanha={{ data: amanha, visitas: visitasAmanha as { praca_id: string; marca_id: string; agendado_hora: string | null; tecnico_id: string | null }[] }}
      rankings={{ atendente: rkAtendente, tecnico: rkTecnico, ...(rede ? { praca: rkPraca } : {}), servico: rkServico }}
    />
  )
}
