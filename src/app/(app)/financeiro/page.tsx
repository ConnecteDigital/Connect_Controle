import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { podeFinanceiro, podeVer, telaInicial } from '@/lib/permissoes'
import { hojeSP } from '@/lib/domain/periodo'
import {
  listarCategorias, listarLancamentos, montarFluxo, recebimentosOs, resumoFinanceiro,
} from '@/lib/db/financeiro'
import { filtroDaUrl } from './filtro'
import { TelaFinanceiro } from './TelaFinanceiro'

export const metadata: Metadata = { title: 'Financeiro' }

export default async function FinanceiroPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sessao, sb, cad } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'financeiro')) redirect(telaInicial(papel))

  const hoje = hojeSP()
  const filtro = filtroDaUrl(sp, cad.pracas, hoje)
  const f = { inicio: filtro.inicio, fim: filtro.fim, praca_id: filtro.praca_id }
  const [categorias, lancamentos, resumo, os] = await Promise.all([
    listarCategorias(sb), listarLancamentos(sb, f), resumoFinanceiro(sb, f), recebimentosOs(sb, f),
  ])
  const id = typeof sp.id === 'string' ? sp.id : null

  return (
    <TelaFinanceiro
      base="/financeiro"
      filtro={filtro}
      hoje={hoje}
      pracas={cad.pracas.map((p) => ({ id: p.id, nome: p.nome }))}
      marcas={cad.marcas.map((m) => ({ id: m.id, nome_curto: m.nome_curto, cor: m.cor }))}
      categorias={categorias}
      resumo={resumo}
      fluxo={montarFluxo(filtro.inicio, filtro.fim, os, lancamentos)}
      lancamentos={lancamentos}
      podeEditar={podeFinanceiro(papel)}
      selecionadoInicial={id && lancamentos.some((l) => l.id === id) ? id : null}
    />
  )
}
