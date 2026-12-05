import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarApp } from '@/lib/app-dados'
import { obterOrcamento } from '@/lib/db/orcamentos'
import { podeOperar, podeVer, telaInicial } from '@/lib/permissoes'
import { DocumentoOrcamento, numeroOrcamento } from '@/components/os/DocumentoOrcamento'
import { ImpressaoPortal } from '@/components/os/ImpressaoPortal'
import { BarraOrcamento } from './BarraOrcamento'

/* =====================================================================
   Orçamento para salvar em PDF e mandar ao cliente — mesma folha e mesmo
   fluxo da OS (imprimir → "Salvar como PDF").
   ===================================================================== */

/** O título vira o nome do arquivo ao salvar em PDF: "Orcamento_000123". */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { title: 'Orçamento' }
  const { data } = await (await createClient()).from('orcamentos').select('numero').eq('id', id).maybeSingle()
  return { title: { absolute: data?.numero ? `Orcamento_${numeroOrcamento(data.numero)}` : 'Orçamento' } }
}

export default async function ImprimirOrcamentoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const { sessao, sb, cad } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'orcamentos')) redirect(telaInicial(papel))

  const o = await obterOrcamento(sb, id)
  if (!o) notFound()
  const praca = cad.pracas.find((p) => p.id === o.praca_id)

  return (
    <div className="flex flex-col">
      <BarraOrcamento id={o.id} numero={o.numero} telefone={o.telefone} nome={o.nome_contato}
        marcarEnviado={podeOperar(papel) && o.status === 'aberto'} voltar={`/orcamentos?id=${o.id}`} />
      <DocumentoOrcamento o={o} pracaNome={praca?.nome ?? null} pracaUf={praca?.uf ?? null} className="print:hidden" />
      <ImpressaoPortal><DocumentoOrcamento o={o} pracaNome={praca?.nome ?? null} pracaUf={praca?.uf ?? null} /></ImpressaoPortal>
    </div>
  )
}
