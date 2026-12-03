import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { podeVer, telaInicial } from '@/lib/permissoes'
import { carregarRelatorio } from '@/lib/db/relatorios'
import { resumoPorZona } from '@/lib/db/zonas'
import { lerPeriodo } from '@/lib/domain/periodo'
import { Relatorios } from './Relatorios'

export const metadata: Metadata = { title: 'Relatórios' }

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/**
 * Relatórios da rede (master, financeiro, visualizador). Praça padrão: a do
 * contexto, com opção "Rede toda" (?praca=todas). Período: atalhos ou
 * intervalo livre (?p=custom&de=&ate=, até 1 ano).
 */
export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sb, sessao, cad, contexto } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'relatorios')) redirect(telaInicial(papel))

  // período (sem "tudo": relatório pesado demais)
  const escolhido = lerPeriodo(sp, 'mes', { permitidos: ['hoje', 'ontem', 'semana', 'mes', 'mes_passado', 'ano', 'ano_passado'], maxDias: 366 })
  const per = escolhido.chave
  const { inicio, fim } = escolhido.periodo!

  // praça: padrão a do contexto (o dono, que só visualiza, abre na rede toda); "todas" = rede toda
  const pracaParam = um(sp.praca)
  const pracaPadrao = papel === 'visualizador' ? null : contexto?.praca_id
  const pracaSel = pracaParam === 'todas' ? null : cad.pracasTodas.find((p) => p.id === (pracaParam ?? pracaPadrao))?.id ?? null
  const marcaSel = cad.marcas.find((m) => m.id === um(sp.m))?.id ?? null

  const temZonas = !!pracaSel && cad.regioes.some((r) => r.praca_id === pracaSel)
  const [dados, zonas] = await Promise.all([
    carregarRelatorio(sb, { inicio, fim, praca_id: pracaSel, marca_id: marcaSel }),
    temZonas ? resumoPorZona(sb, { praca_id: pracaSel!, marca_id: marcaSel, inicio, fim }) : Promise.resolve(null),
  ])

  return (
    <Relatorios
      base="/relatorios"
      per={per}
      inicio={inicio}
      fim={fim}
      periodoTexto={inicio === fim ? br(inicio) : `${br(inicio)} a ${br(fim)}`}
      pracaSel={pracaSel}
      marcaSel={marcaSel}
      pracas={cad.pracasTodas.map((p) => ({ id: p.id, nome: p.nome }))}
      marcas={cad.marcas.map((m) => ({ id: m.id, nome: m.nome_curto ?? m.nome, cor: m.cor }))}
      dados={dados}
      zonas={zonas}
    />
  )
}
