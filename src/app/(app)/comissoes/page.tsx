import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { podeFinanceiro, podeVer, telaInicial } from '@/lib/permissoes'
import { hojeSP } from '@/lib/domain/periodo'
import { comissoesPorTecnico, osComissaoPendente, pagamentosComissao, somaDias } from '@/lib/db/financeiro'
import { filtroDaUrl } from '@/app/(app)/financeiro/filtro'
import { termosADescontar } from '@/lib/db/multas'
import Link from 'next/link'
import { chamadosPlantao } from '@/lib/db/plantao'
import { segItem, Segmentado } from '@/components/ui'
import { TelaComissoes } from './TelaComissoes'
import { TelaPlantao } from './TelaPlantao'

/** Técnicos × Plantão das atendentes (a aba Plantão só aparece pra quem tem profiles.ve_plantao). */
function Abas({ ativa }: { ativa: 'tecnicos' | 'plantao' }) {
  return (
    <Segmentado className="mb-3">
      <Link href="/comissoes" scroll={false} className={segItem(ativa === 'tecnicos')}>Técnicos</Link>
      <Link href="/comissoes?aba=plantao" scroll={false} className={segItem(ativa === 'plantao')}>Plantão das atendentes</Link>
    </Segmentado>
  )
}

export const metadata: Metadata = { title: 'Comissões' }

export default async function ComissoesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sessao, sb, cad } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'comissoes')) redirect(telaInicial(papel))

  const hoje = hojeSP()
  const vePlantao = !!sessao.profile.ve_plantao
  if (vePlantao && sp.aba === 'plantao') {
    const mesAtual = hoje.slice(0, 7)
    const mes = typeof sp.mes === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes) && sp.mes <= mesAtual ? sp.mes : mesAtual
    const [y, m] = mes.split('-').map(Number)
    const fim = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
    // ?fds=sábado abre o relatório daquele fim de semana (pode cruzar a virada do mês)
    const fds = typeof sp.fds === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(sp.fds) && new Date(`${sp.fds}T12:00:00Z`).getUTCDay() === 6 && sp.fds <= hoje ? sp.fds : null
    const chamados = fds ? await chamadosPlantao(sb, fds, somaDias(fds, 1)) : await chamadosPlantao(sb, `${mes}-01`, fim)
    return (
      <>
        <div className="print:hidden"><Abas ativa="plantao" /></div>
        <TelaPlantao mes={mes} mesAtual={mesAtual} chamados={chamados} fds={fds} emitidoEm={`${hoje.slice(8, 10)}/${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`} />
      </>
    )
  }
  const filtro = filtroDaUrl(sp, cad.pracas, hoje)
  const f = { inicio: filtro.inicio, fim: filtro.fim, praca_id: filtro.praca_id }
  // histórico: do período até ~3 meses antes (para o painel do técnico)
  const [comissoes, osPendentes, pagamentos, multas] = await Promise.all([
    comissoesPorTecnico(sb, f), osComissaoPendente(sb, f), pagamentosComissao(sb, somaDias(filtro.inicio, -92), filtro.praca_id),
    termosADescontar(sb).catch(() => []),
  ])
  const id = typeof sp.id === 'string' ? sp.id : null

  return (
    <>
    {vePlantao && <Abas ativa="tecnicos" />}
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
    </>
  )
}
