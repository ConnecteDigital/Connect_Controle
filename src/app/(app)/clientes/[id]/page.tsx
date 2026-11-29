import type { CSSProperties, ReactNode } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AlertTriangle, ArrowLeft, Mail, MapPin, MessageCircle, Phone, IdCard } from 'lucide-react'
import { carregarApp } from '@/lib/app-dados'
import { obterCliente } from '@/lib/db/clientes'
import { formataTelefone, linkWhatsappCliente } from '@/lib/domain/telefone'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { dataBR, haQuanto } from '@/lib/domain/formato'
import { btn, Card, Ponto, StatusPill, Vazio } from '@/components/ui'
import type { Cliente } from '@/lib/types'
import { Negativar } from './Negativar'

function enderecoCliente(c: Cliente): { linha1: string; linha2: string } | null {
  const rua = [c.logradouro, c.numero].filter(Boolean).join(', ')
  const linha1 = [rua, c.complemento].filter(Boolean).join(' — ')
  const cidade = [c.cidade, c.uf].filter(Boolean).join('/')
  const linha2 = [c.bairro, cidade, c.cep ? `CEP ${c.cep}` : null].filter(Boolean).join(' · ')
  if (!linha1 && !linha2) return null
  return { linha1, linha2 }
}

/** Ficha do cliente: contato, negativação e histórico em todas as praças e marcas. */
export default async function ClientePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { sb, cad } = await carregarApp()
  const dados = await obterCliente(sb, id)
  if (!dados) notFound()
  const { cliente: c, chamados } = dados

  // valor das OS (se der erro, a ficha aparece sem valores)
  const totalPorChamado = new Map<string, number>()
  if (chamados.length) {
    const { data } = await sb.from('ordens_servico').select('chamado_id,total').in('chamado_id', chamados.map((ch) => ch.id))
    for (const os of (data ?? []) as { chamado_id: string; total: number | string | null }[]) {
      totalPorChamado.set(os.chamado_id, (totalPorChamado.get(os.chamado_id) ?? 0) + Number(os.total ?? 0))
    }
  }
  const faturado = [...totalPorChamado.values()].reduce((a, v) => a + v, 0)
  const executados = chamados.filter((ch) => ch.status === 'executado').length
  const cancelados = chamados.filter((ch) => ch.status === 'cancelado').length
  const ultimo = chamados[0]

  const praca = new Map(cad.pracas.map((p) => [p.id, p]))
  const marca = new Map(cad.marcas.map((m) => [m.id, m]))
  const wa = c.telefone ? linkWhatsappCliente(c.telefone) : null
  const endereco = enderecoCliente(c)

  return (
    <div className="flex flex-col gap-5">
      {/* ------------------------------------------------------------ cabeçalho */}
      <header className="flex flex-col gap-4">
        <Link href="/chamados" className="inline-flex w-fit items-center gap-1 text-[12.5px] text-soft hover:text-fg">
          <ArrowLeft size={14} /> Chamados
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em]">{c.nome}</h1>
              {c.negativado && <span className="pill" style={{ '--st': 'var(--negative)' } as CSSProperties}>Negativado</span>}
            </div>
            <p className="mt-1 text-[12.5px] text-faint">Cliente desde {dataBR(c.created_at)}</p>
          </div>
          <div className="flex w-full flex-wrap items-start gap-2 sm:w-auto sm:justify-end">
            {wa && (
              <a href={wa} target="_blank" rel="noreferrer" className={btn.secundario}>
                <MessageCircle size={15} /> WhatsApp
              </a>
            )}
            <Negativar id={c.id} negativado={c.negativado} motivo={c.motivo_negativo} />
          </div>
        </div>

        <dl className="grid gap-x-6 gap-y-2.5 text-[13px] sm:grid-cols-2 xl:grid-cols-[auto_auto_minmax(0,1fr)] xl:justify-start">
          {c.telefone && (
            <Info icone={<Phone size={14} />} rotulo="Telefone">
              {wa ? <a href={wa} target="_blank" rel="noreferrer" className="num font-medium hover:text-primary-ink">{formataTelefone(c.telefone)}</a>
                : <span className="num font-medium">{formataTelefone(c.telefone)}</span>}
              {c.telefone2 && <span className="num text-soft"> · {formataTelefone(c.telefone2)}</span>}
            </Info>
          )}
          {(c.email || c.cpf_cnpj) && (
            <Info icone={c.email ? <Mail size={14} /> : <IdCard size={14} />} rotulo={c.email ? 'E-mail' : 'CPF/CNPJ'}>
              {c.email && <span className="break-all">{c.email}</span>}
              {c.email && c.cpf_cnpj && <span className="text-soft"> · </span>}
              {c.cpf_cnpj && <span className="num text-soft">{c.cpf_cnpj}</span>}
            </Info>
          )}
          {endereco && (
            <Info icone={<MapPin size={14} />} rotulo="Endereço">
              {endereco.linha1 && <span className="block">{endereco.linha1}</span>}
              {endereco.linha2 && <span className="block text-soft">{endereco.linha2}</span>}
              {c.referencia && <span className="block text-[12px] text-faint">Ref.: {c.referencia}</span>}
            </Info>
          )}
        </dl>
      </header>

      {c.negativado && (
        <div role="note" className="flex gap-2.5 rounded-xl border border-negative/30 bg-[color-mix(in_srgb,var(--negative)_8%,transparent)] px-4 py-3 text-[13px]">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-negative" />
          <div className="min-w-0">
            <p className="font-semibold text-negative">Cliente negativado</p>
            <p className="mt-0.5 whitespace-pre-line">{c.motivo_negativo || <span className="text-soft">Sem motivo registrado.</span>}</p>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------ números */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero label="Chamados" valor={chamados.length} detalhe={ultimo ? `último ${haQuanto(ultimo.created_at)}` : 'nenhum ainda'} />
        <Numero label="Executados" valor={executados}
          detalhe={chamados.length ? `${Math.round((100 * executados) / chamados.length)}% dos chamados` : '—'} />
        <Numero label="Cancelados" valor={cancelados} detalhe={cancelados ? 'com motivo no chamado' : 'nenhum'} />
        <Numero label="Faturado" valor={formataDinheiro(faturado)} detalhe={`${totalPorChamado.size} OS no total`} />
      </div>

      {c.observacoes && (
        <Card titulo="Observações"><p className="whitespace-pre-line text-[13px]">{c.observacoes}</p></Card>
      )}

      {/* ------------------------------------------------------------ histórico */}
      <Card titulo="Histórico" sub={`Todas as praças e marcas · ${chamados.length} ${chamados.length === 1 ? 'chamado' : 'chamados'}`} padding={false}>
        {chamados.length === 0 ? (
          <div className="border-t border-line"><Vazio titulo="Nenhum chamado">Os chamados deste cliente aparecem aqui.</Vazio></div>
        ) : (
          <>
            {/* desktop / tablet */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[11.5px] text-faint">
                    <th className="py-1.5 pl-5 font-medium">Nº</th>
                    <th className="py-1.5 pl-3 font-medium">Contato</th>
                    <th className="py-1.5 pl-3 font-medium">Praça · marca</th>
                    <th className="py-1.5 pl-3 font-medium">Problema</th>
                    <th className="py-1.5 pl-3 font-medium">Status</th>
                    <th className="py-1.5 pl-3 text-right font-medium">Valor</th>
                    <th className="py-1.5 pl-3 pr-5 font-medium">Atendente</th>
                  </tr>
                </thead>
                <tbody>
                  {chamados.map((ch) => {
                    const m = marca.get(ch.marca_id)
                    const valor = totalPorChamado.get(ch.id)
                    return (
                      <tr key={ch.id} className="border-t border-line hover:bg-hover">
                        <td className="whitespace-nowrap py-2 pl-5">
                          <Link href={`/chamados/${ch.id}`} className="num font-mono text-[12px] font-medium text-primary-ink hover:underline">{ch.numero}</Link>
                        </td>
                        <td className="num whitespace-nowrap py-2 pl-3 text-soft">{dataBR(ch.data_contato)} <span className="text-faint">{ch.hora_contato?.slice(0, 5)}</span></td>
                        <td className="whitespace-nowrap py-2 pl-3">
                          <span className="inline-flex items-center gap-1.5"><Ponto cor={m?.cor} />{praca.get(ch.praca_id)?.nome ?? '—'} <span className="text-soft">· {m?.nome_curto ?? '—'}</span></span>
                        </td>
                        <td className="max-w-[260px] truncate py-2 pl-3">{ch.problema || <span className="text-faint">—</span>}</td>
                        <td className="py-2 pl-3"><StatusPill status={ch.status} /></td>
                        <td className="num whitespace-nowrap py-2 pl-3 text-right">{valor !== undefined ? formataDinheiro(valor) : <span className="text-faint">—</span>}</td>
                        <td className="max-w-[160px] truncate py-2 pl-3 pr-5 text-soft">{ch.atendente_nome || '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* celular */}
            <ul className="md:hidden">
              {chamados.map((ch) => {
                const m = marca.get(ch.marca_id)
                const valor = totalPorChamado.get(ch.id)
                return (
                  <li key={ch.id} className="border-t border-line">
                    <Link href={`/chamados/${ch.id}`} className="block px-4 py-3 active:bg-hover">
                      <div className="flex items-center justify-between gap-2">
                        <span className="num font-mono text-[12px] font-medium text-primary-ink">{ch.numero}</span>
                        <span className="num text-[12px] text-soft">{dataBR(ch.data_contato)}</span>
                      </div>
                      <p className="mt-1 truncate text-[13px] font-medium">{ch.problema || 'Sem problema informado'}</p>
                      <div className="mt-1.5 flex items-center gap-2 text-[12px] text-soft">
                        <Ponto cor={m?.cor} />
                        <span className="min-w-0 truncate">{praca.get(ch.praca_id)?.nome} · {m?.nome_curto}{ch.atendente_nome ? ` · ${ch.atendente_nome}` : ''}</span>
                        <span className="ml-auto flex shrink-0 items-center gap-2">
                          {valor !== undefined && <span className="num font-medium text-fg">{formataDinheiro(valor)}</span>}
                          <StatusPill status={ch.status} />
                        </span>
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </Card>
    </div>
  )
}

function Info({ icone, rotulo, children }: { icone: ReactNode; rotulo: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 gap-2.5">
      <span className="mt-0.5 text-faint" aria-hidden>{icone}</span>
      <div className="min-w-0">
        <dt className="sr-only">{rotulo}</dt>
        <dd className="m-0">{children}</dd>
      </div>
    </div>
  )
}

function Numero({ label, valor, detalhe }: { label: string; valor: ReactNode; detalhe?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface px-4 py-3.5">
      <p className="text-[12px] text-soft">{label}</p>
      <p className="num mt-0.5 truncate text-[20px] font-bold leading-tight tracking-[-0.02em]">{valor}</p>
      {detalhe && <p className="mt-0.5 truncate text-[11.5px] text-faint">{detalhe}</p>}
    </div>
  )
}
