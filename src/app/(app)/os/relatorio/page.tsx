import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarApp } from '@/lib/app-dados'
import { podeVer, telaInicial, veRedeToda } from '@/lib/permissoes'
import { osDoPeriodo, STATUS_PAGAMENTO } from '@/lib/db/ordens'
import { hojeSP } from '@/lib/domain/periodo'
import { dataBR } from '@/lib/domain/formato'
import type { StatusPagamento } from '@/lib/types'
import { DocumentoRelatorioOs, resumoDasOs } from '@/components/os/DocumentoRelatorioOs'
import { ImpressaoPortal } from '@/components/os/ImpressaoPortal'
import { BarraRelatorio } from '@/components/os/BarraRelatorio'
import { periodoDaUrl } from '../../orcamentos/comum'

/* =====================================================================
   Relatório de OS da tela de OS, para imprimir / salvar em PDF, com os
   mesmos filtros da tela (período, base, marca, técnico e situação do
   pagamento): resumo por base e a lista de OS de cada base.
   ===================================================================== */

const UUID = /^[0-9a-f-]{36}$/i
/** ?tec= com um ou mais ids (mesmo técnico em mais de uma base), separados por vírgula */
const tecValido = (v: string) => v.split(',').length <= 20 && v.split(',').every((x) => UUID.test(x))
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')

type SP = Record<string, string | undefined>

/** O título vira o nome do arquivo ao salvar em PDF. */
export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  const sp = await searchParams
  const { de, ate } = periodoDaUrl(sp)
  const tec = sp.tec && tecValido(sp.tec)
    ? (await (await createClient()).from('tecnicos').select('nome').eq('id', sp.tec.split(',')[0]).maybeSingle()).data?.nome ?? null
    : null
  return { title: { absolute: ['Relatorio_OS', tec ? semAcento(tec) : null, de && ate ? `${de}_a_${ate}` : null].filter(Boolean).join('_') } }
}

export default async function RelatorioOsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const { sessao, sb, cad, contexto, todasMarcas } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'os')) redirect(telaInicial(papel))
  if (!contexto) return null

  // mesmos filtros da tela de OS
  const { per, de, ate, label } = periodoDaUrl(sp)
  const rede = veRedeToda(papel)
  const pracaId = !rede ? contexto.praca_id
    : sp.praca === 'rede' ? null
    : cad.pracas.some((p) => p.id === sp.praca) ? sp.praca! : contexto.praca_id
  const marcaId = !rede ? (todasMarcas ? null : contexto.marca_id) : cad.marcas.some((m) => m.id === sp.marca) ? sp.marca! : null
  const tecId = sp.tec && tecValido(sp.tec) ? sp.tec : null
  const status = STATUS_PAGAMENTO.some((s) => s.v === sp.s) ? (sp.s as StatusPagamento) : null

  const [os, tec] = await Promise.all([
    osDoPeriodo(sb, { de: de ?? null, ate: ate ?? null, praca_id: pracaId, marca_id: marcaId, tecnico_id: tecId, status }),
    tecId ? sb.from('tecnicos').select('nome').eq('id', tecId.split(',')[0]).maybeSingle().then((r) => r.data) : Promise.resolve(null),
  ])
  const nomeBase = (id: string) => cad.pracasTodas.find((p) => p.id === id)?.nome ?? 'Base'
  const resumo = resumoDasOs(os, nomeBase)

  const filtro = [
    tec?.nome ? `Técnico: ${tec.nome}` : null,
    pracaId ? nomeBase(pracaId) : 'Todas as bases',
    marcaId ? `só ${cad.marcas.find((m) => m.id === marcaId)?.nome_curto ?? ''}` : null,
    status ? `só ${STATUS_PAGAMENTO.find((s) => s.v === status)?.l.toLowerCase()}` : null,
  ].filter(Boolean).join(' · ')
  const datas = de && ate ? (de === ate ? dataBR(de) : `${dataBR(de)} a ${dataBR(ate)}`) : 'todas as datas'

  // volta para a tela de OS com os mesmos filtros
  const q = new URLSearchParams()
  for (const k of ['p', 'de', 'ate', 'praca', 'marca', 'tec', 's']) { const v = sp[k]; if (v) q.set(k, v) }
  const voltar = `/os?${q}`

  const doc = { periodo: per === 'tudo' ? 'Tudo' : label, datas, filtro, resumo, os, emitidoEm: dataBR(hojeSP()) }
  return (
    <div className="flex flex-col">
      <BarraRelatorio voltar={voltar} rotuloVoltar="Ordens de serviço" titulo={`Relatório de OS · ${filtro}`} sub={`${doc.periodo} · ${datas} · ${os.length} OS`} />
      <DocumentoRelatorioOs {...doc} className="print:hidden" />
      <ImpressaoPortal><DocumentoRelatorioOs {...doc} /></ImpressaoPortal>
    </div>
  )
}
