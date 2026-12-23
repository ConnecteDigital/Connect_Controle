import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { listarOs, obterOs, osRecebidasForaDoPeriodo, STATUS_PAGAMENTO } from '@/lib/db/ordens'
import { hojeSP } from '@/lib/domain/periodo'
import { zonasDaPraca } from '@/lib/domain/zonas'
import { podeFinanceiro, podeOperar, podeVer, telaInicial, veRedeToda } from '@/lib/permissoes'
import type { StatusPagamento } from '@/lib/types'
import { periodoDaUrl } from '../orcamentos/comum'
import { TelaOs } from './TelaOs'

export const metadata = { title: 'Ordens de serviço' }

export default async function OsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const { sessao, sb, cad, contexto, todasMarcas } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'os')) redirect(telaInicial(papel))
  if (!contexto) return null

  const { per, de, ate, label } = periodoDaUrl(sp)
  // atendente: linha atual. master/financeiro: rede, com praça (padrão: a do contexto) e marca opcionais
  const rede = veRedeToda(papel)
  const pracaId = !rede ? contexto.praca_id
    : sp.praca === 'rede' ? null
    : cad.pracas.some((p) => p.id === sp.praca) ? sp.praca! : contexto.praca_id
  const marcaId = !rede ? (todasMarcas ? null : contexto.marca_id) : cad.marcas.some((m) => m.id === sp.marca) ? sp.marca! : null

  const [ordens, recebidasFora] = await Promise.all([
    listarOs(sb, { praca_id: pracaId, marca_id: marcaId, de, ate }),
    // OS de outro mês com parcela paga neste período (ex.: boleto de outubro pago agora)
    de && ate ? osRecebidasForaDoPeriodo(sb, { de, ate, praca_id: pracaId, marca_id: marcaId }).catch(() => []) : Promise.resolve([]),
  ])
  // link direto para uma OS fora do período/filtro (atendente só abre as da linha atual)
  let extra = sp.id && !ordens.some((o) => o.id === sp.id) && !recebidasFora.some((r) => r.os.id === sp.id) ? await obterOs(sb, sp.id).catch(() => null) : null
  if (extra && !rede && (extra.chamado.praca_id !== contexto.praca_id || extra.chamado.marca_id !== contexto.marca_id)) extra = null

  return (
    <TelaOs
      ordens={ordens} recebidasFora={recebidasFora} extra={extra} per={per} de={de} ate={ate} perLabel={label} hoje={hojeSP()} rede={rede} pracaId={pracaId} marcaId={marcaId}
      pracas={cad.pracas.map((p) => ({ id: p.id, nome: p.nome }))}
      marcas={cad.marcas.map((m) => ({ id: m.id, nome: m.nome, nome_curto: m.nome_curto }))}
      podePagar={podeOperar(papel) || podeFinanceiro(papel)}
      podeEditar={podeOperar(papel)}
      zonas={zonasDaPraca(cad.regioes, pracaId)}
      idInicial={sp.id ?? null}
      tecInicial={sp.tec ?? null}
      statusInicial={STATUS_PAGAMENTO.some((s) => s.v === sp.s) ? (sp.s as StatusPagamento) : null}
    />
  )
}
