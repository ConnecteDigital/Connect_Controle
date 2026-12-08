import { getSessao } from '@/lib/sessao'
import { createClient } from '@/lib/supabase/server'
import { renderDanfse } from '@/lib/nfse/danfse/danfse-pdf'

/** DANFSe (PDF da nota) gerado aqui a partir do XML autorizado, no modelo oficial v2.0. */
export const maxDuration = 30

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  if (!(await getSessao())) return new Response('Faça login.', { status: 401 })
  const sb = await createClient()
  const { data } = await sb.from('notas_fiscais').select('xml,numero,status,tomador_nome').eq('id', id).maybeSingle()
  const n = data as { xml: string | null; numero: string | null; status: string; tomador_nome: string | null } | null
  if (!n?.xml) return new Response('Nota não encontrada.', { status: 404 })
  const pdf = await renderDanfse(n.xml, { status: n.status === 'cancelada' ? 'cancelled' : undefined })
  const nome = `NFS-e ${n.numero ?? ''} ${n.tomador_nome ?? ''}`.trim().replace(/[^\p{L}\p{N} .-]/gu, '').slice(0, 80)
  const baixar = new URL(req.url).searchParams.has('baixar')
  return new Response(Buffer.from(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${baixar ? 'attachment' : 'inline'}; filename="${nome.replace(/[^\x20-\x7e]/g, '_')}.pdf"; filename*=UTF-8''${encodeURIComponent(nome)}.pdf`,
      'Cache-Control': 'private, no-store',
    },
  })
}
