import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { podeVer, telaInicial, veRedeToda } from '@/lib/permissoes'
import { agrupaPorPraca, resumoPracas } from '@/lib/db/painel'
import { osDoPeriodo } from '@/lib/db/ordens'
import { hojeSP, lerPeriodo } from '@/lib/domain/periodo'
import { dataBR } from '@/lib/domain/formato'
import { DocumentoRelatorioOs, type ResumoBase } from '@/components/os/DocumentoRelatorioOs'
import { ImpressaoPortal } from '@/components/os/ImpressaoPortal'
import { BarraRelatorio } from '@/components/os/BarraRelatorio'

/* =====================================================================
   Relatório de OS para imprimir / salvar em PDF, com os mesmos filtros do
   Painel (período, base e marca na URL). Rede toda: resumo por base e as
   OS de cada base; uma base escolhida: só ela. Atendente/coordenador: a
   linha em que está trabalhando, como no Painel.
   ===================================================================== */

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null

/** O título vira o nome do arquivo ao salvar em PDF. */
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const sp = await searchParams
  const per = lerPeriodo(sp, 'hoje', { maxDias: 366 }).periodo
  return { title: { absolute: per ? `Relatorio_OS_${per.inicio}_a_${per.fim}` : 'Relatorio_OS' } }
}

export default async function ImprimirPainelPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sb, sessao, cad, contexto, praca, marca } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'painel')) redirect(telaInicial(papel))

  const rede = veRedeToda(papel)
  const escolhido = lerPeriodo(sp, 'hoje', { permitidos: ['hoje', 'ontem', 'semana', 'mes', 'mes_passado', 'ano', 'ano_passado'], maxDias: 366 })
  const intervalo = escolhido.periodo!
  const marcaSel = rede ? cad.marcas.find((m) => m.id === um(sp.m))?.id ?? null : contexto?.marca_id ?? null
  const pracaSel = rede ? cad.pracasTodas.find((p) => p.id === um(sp.praca))?.id ?? null : contexto?.praca_id ?? null

  const f = { inicio: intervalo.inicio, fim: intervalo.fim, praca_id: pracaSel, marca_id: marcaSel }
  const [linhas, os] = await Promise.all([
    resumoPracas(sb, f),
    osDoPeriodo(sb, { de: intervalo.inicio, ate: intervalo.fim, praca_id: pracaSel, marca_id: marcaSel }),
  ])

  // ordem das bases: maior faturado primeiro (base sem nada no período fica de fora)
  const resumo: ResumoBase[] = agrupaPorPraca(linhas)
    .filter((g) => g.chamados > 0 || g.os_qtd > 0)
    .sort((a, b) => b.faturado - a.faturado || a.praca.localeCompare(b.praca))
    .map((g) => ({ praca_id: g.praca_id, nome: g.praca, contatos: g.chamados, os: g.os_qtd, faturado: g.faturado, recebido: g.recebido, a_receber: g.a_receber }))

  const nomeBase = pracaSel ? cad.pracasTodas.find((p) => p.id === pracaSel)?.nome ?? praca?.nome ?? 'Base' : 'Todas as bases'
  const nomeMarca = marcaSel ? (cad.marcas.find((m) => m.id === marcaSel)?.nome_curto ?? marca?.nome_curto ?? null) : null
  const filtro = [nomeBase, nomeMarca && `só ${nomeMarca}`].filter(Boolean).join(' · ')
  const datas = intervalo.inicio === intervalo.fim ? dataBR(intervalo.inicio) : `${dataBR(intervalo.inicio)} a ${dataBR(intervalo.fim)}`
  const hoje = hojeSP()

  // volta para o Painel com os mesmos filtros
  const q = new URLSearchParams()
  for (const k of ['p', 'de', 'ate', 'm', 'praca']) { const v = um(sp[k]); if (v) q.set(k, v) }
  const voltar = q.toString() ? `/painel?${q}` : '/painel'

  const doc = { periodo: intervalo.label, datas, filtro, resumo, os, emitidoEm: dataBR(hoje) }
  return (
    <div className="flex flex-col">
      <BarraRelatorio voltar={voltar} rotuloVoltar="Painel" titulo={`Relatório de OS · ${filtro}`} sub={`${intervalo.label} · ${datas} · ${os.length} OS`} />
      <DocumentoRelatorioOs {...doc} className="print:hidden" />
      <ImpressaoPortal><DocumentoRelatorioOs {...doc} /></ImpressaoPortal>
    </div>
  )
}
