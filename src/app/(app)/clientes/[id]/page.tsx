import { redirect } from 'next/navigation'

/** Link antigo da ficha: agora o cliente abre no painel da lista. */
export default async function ClienteLegado({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/clientes?id=${encodeURIComponent(id)}`)
}
