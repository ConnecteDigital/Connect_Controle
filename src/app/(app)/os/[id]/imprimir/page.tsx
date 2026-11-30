import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarApp } from '@/lib/app-dados'
import { buscarOsPublica, tokenDaOs } from '@/lib/db/os-virtual'
import { podeVer, telaInicial } from '@/lib/permissoes'
import { DocumentoOS, dataHoraAssinatura, numeroOs } from '@/components/os/DocumentoOS'
import { ImpressaoPortal } from '@/components/os/ImpressaoPortal'
import { BarraImpressao } from './BarraImpressao'

/* =====================================================================
   OS para imprimir / salvar em PDF e mandar o link de assinatura.
   A RLS decide se o usuário enxerga a OS (busca do token); o documento
   vem da mesma RPC da página pública, para sair idêntico.
   ===================================================================== */

/** O título vira o nome do arquivo ao salvar em PDF: "Ordem_000843". */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { title: 'Ordem de serviço' }
  const { data } = await (await createClient()).from('ordens_servico').select('numero').eq('id', id).maybeSingle()
  return { title: { absolute: data?.numero ? `Ordem_${numeroOs(data.numero)}` : 'Ordem de serviço' } }
}

export default async function ImprimirOsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { sessao, sb } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'os')) redirect(telaInicial(papel))

  const token = await tokenDaOs(sb, id)
  if (!token) notFound()
  const os = await buscarOsPublica(sb, token)
  if (!os) notFound()

  return (
    <div className="flex flex-col">
      <BarraImpressao token={token} numero={os.numero} telefone={os.cliente.telefone}
        assinadaEm={os.assinatura ? dataHoraAssinatura(os.assinatura.assinado_em) : null} voltar={`/os?id=${id}`} />
      <DocumentoOS os={os} className="print:hidden" />
      <ImpressaoPortal><DocumentoOS os={os} /></ImpressaoPortal>
    </div>
  )
}
