import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { podeFinanceiro, podeVer, telaInicial } from '@/lib/permissoes'
import { hojeSP } from '@/lib/domain/periodo'
import { comissoesPorTecnico, osComissaoPendente, pagamentosComissao, somaDias } from '@/lib/db/financeiro'
import { filtroDaUrl } from '@/app/(app)/financeiro/filtro'
import { termosADescontar } from '@/lib/db/multas'
import { TelaComissoes } from './TelaComissoes'

export const metadata: Metadata = { title: 'Comissões' }

export default async function ComissoesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sessao, sb, cad } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'comissoes')) redirect(telaInicial(papel))

  const hoje = hojeSP()
  const filtro = filtroDaUrl(sp, cad.pracas, hoje)
  const f = { inicio: filtro.inicio, fim: filtro.fim, praca_id: filtro.praca_id }
  // histórico: do período até ~3 meses antes (para o painel do técnico)
  const [comissoes, osPendentes, pagamentos, multas] = await Promise.all([
    comissoesPorTecnico(sb, f), osComissaoPendente(sb, f), pagamentosComissao(sb, somaDias(filtro.inicio, -92), filtro.praca_id),
    termosADescontar(sb).catch(() => []),
  ])
  const id = typeof sp.id === 'string' ? sp.id : null

  return (
    <TelaComissoes
      base="/comissoes"
      filtro={filtro}
      hoje={hoje}
      pracas={cad.pracas.map((p) => ({ id: p.id, nome: p.nome }))}
      comissoes={comissoes}
      osPendentes={osPendentes}
      pagamentos={pagamentos.filter((p) => p.pago_em <= filtro.fim)}
      multas={multas}
      podeEditar={podeFinanceiro(papel)}
      selecionadoInicial={id && comissoes.some((c) => c.tecnico_id === id) ? id : null}
    />
  )
}
