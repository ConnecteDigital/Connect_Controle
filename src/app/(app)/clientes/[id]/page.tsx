import Link from 'next/link'
import { notFound } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { obterCliente } from '@/lib/db/clientes'
import { formataTelefone } from '@/lib/domain/telefone'
import { dataHoraCurta } from '@/lib/domain/formato'
import { Card, StatusBadge } from '@/components/ui'
import { Negativar } from './Negativar'

export default async function ClientePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { sb, cad } = await carregarApp()
  const dados = await obterCliente(sb, id)
  if (!dados) notFound()
  const { cliente: c, chamados } = dados
  const nome = (lista: { id: string }[], x: string, campo: string) => (lista.find((i) => i.id === x) as Record<string, string> | undefined)?.[campo]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{c.nome}</h1>
        {c.negativado && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">Negativado</span>}
        <span className="text-sm text-[var(--foreground-soft)]">{formataTelefone(c.telefone)}</span>
        <div className="ml-auto"><Negativar id={c.id} negativado={c.negativado} motivo={c.motivo_negativo} /></div>
      </div>
      {c.negativado && c.motivo_negativo && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{c.motivo_negativo}</p>}
      <Card titulo={`Histórico (${chamados.length}) — todas as praças e marcas`}>
        <table className="w-full text-sm">
          <tbody>
            {chamados.map((ch) => (
              <tr key={ch.id} className="border-t border-[var(--border)]">
                <td className="py-2 font-mono text-xs"><Link className="underline" href={`/chamados/${ch.id}`}>{ch.numero}</Link></td>
                <td>{dataHoraCurta(ch.data_contato, ch.hora_contato)}</td>
                <td>{nome(cad.pracas, ch.praca_id, 'nome')} · {nome(cad.marcas, ch.marca_id, 'nome_curto')}</td>
                <td>{ch.problema}</td>
                <td><StatusBadge status={ch.status} /></td>
                <td className="text-xs">{ch.atendente_nome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
