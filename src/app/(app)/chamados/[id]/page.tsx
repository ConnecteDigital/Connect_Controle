import { redirect } from 'next/navigation'

/** Link antigo do chamado: agora ele abre no painel ao lado da lista. */
export default async function ChamadoPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams])
  redirect(`/chamados?p=tudo&id=${id}${sp.romaneio === '1' ? '&romaneio=1' : ''}`)
}
