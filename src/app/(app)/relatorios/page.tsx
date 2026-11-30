import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { podeVer, telaInicial } from '@/lib/permissoes'
import { carregarRelatorio } from '@/lib/db/relatorios'
import { somaDias } from '@/lib/db/painel'
import { periodo } from '@/lib/domain/periodo'
import { PERIODOS } from '../painel/formato'
import { Relatorios, type PeriodoRel } from './Relatorios'
import { dataValida } from './rotulos'

export const metadata: Metadata = { title: 'Relatórios' }

const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/**
 * Relatórios da rede (master, financeiro, visualizador). Praça padrão: a do
 * contexto, com opção "Rede toda" (?praca=todas). Período: atalhos ou
 * intervalo personalizado (?p=personalizado&de=&ate=, até 1 ano).
 */
export default async function RelatoriosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sb, sessao, cad, contexto } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'relatorios')) redirect(telaInicial(papel))

  // período
  const atalho = PERIODOS.find((p) => p.v === um(sp.p))?.v ?? 'mes'
  let per: PeriodoRel = atalho
  let { inicio, fim } = periodo(atalho)
  const de = um(sp.de)
  const ate = um(sp.ate)
  if (um(sp.p) === 'personalizado' && dataValida(de) && dataValida(ate)) {
    per = 'personalizado'
    ;[inicio, fim] = de <= ate ? [de, ate] : [ate, de]
    if (somaDias(inicio, 366) < fim) inicio = somaDias(fim, -366)
  }

  // praça: padrão a do contexto; "todas" = rede toda
  const pracaParam = um(sp.praca)
  const pracaSel = pracaParam === 'todas' ? null : cad.pracasTodas.find((p) => p.id === (pracaParam ?? contexto?.praca_id))?.id ?? null
  const marcaSel = cad.marcas.find((m) => m.id === um(sp.m))?.id ?? null

  const dados = await carregarRelatorio(sb, { inicio, fim, praca_id: pracaSel, marca_id: marcaSel })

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
    />
  )
}
