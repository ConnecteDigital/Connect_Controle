import { notFound } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { obterChamado } from '@/lib/db/chamados'
import { romaneioDoChamado } from '@/lib/romaneio-chamado'
import { DetalheChamado } from './DetalheChamado'

export default async function ChamadoPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams])
  const { sb, cad, sessao } = await carregarApp()
  const dados = await obterChamado(sb, id)
  if (!dados) notFound()
  const c = dados.chamado
  return (
    <DetalheChamado {...dados} cad={cad}
      podeExcluir={sessao.gestor || c.atendente_id === sessao.userId}
      romaneio={c.agendado_data ? romaneioDoChamado(c, cad, sessao.empresa, sessao.profile.nome) : null}
      destaqueRomaneio={sp.romaneio === '1'} />
  )
}
