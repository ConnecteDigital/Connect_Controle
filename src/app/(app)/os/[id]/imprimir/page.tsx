import { notFound, redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { buscarOsPublica, tokenDaOs } from '@/lib/db/os-virtual'
import { podeVer, telaInicial } from '@/lib/permissoes'
import { DocumentoOS, dataHoraAssinatura } from '@/components/os/DocumentoOS'
import { ImpressaoPortal } from '@/components/os/ImpressaoPortal'
import { BarraImpressao } from './BarraImpressao'

/* =====================================================================
   OS para imprimir / salvar em PDF e mandar o link de assinatura.
   A RLS decide se o usuário enxerga a OS (busca do token); o documento
   vem da mesma RPC da página pública, para sair idêntico.
   ===================================================================== */

export const metadata = { title: 'Imprimir OS' }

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
