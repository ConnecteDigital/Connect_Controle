import Link from 'next/link'
import { notFound } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { obterChamado } from '@/lib/db/chamados'
import { hojeSP } from '@/lib/domain/periodo'
import { formataTelefone, linkWhatsappCliente } from '@/lib/domain/telefone'
import { dataBR, enderecoCompleto, linkMapa } from '@/lib/domain/romaneio'
import { TURNO_LABEL } from '@/lib/domain/turno'
import { STATUS_LABEL } from '@/lib/domain/status'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { Card, StatusBadge } from '@/components/ui'
import { AcoesChamado } from './AcoesChamado'
import { Romaneio } from './Romaneio'
import { romaneioDoChamado } from '@/lib/romaneio-chamado'
import { OsEditor } from './OsEditor'
import { EditarChamado } from './EditarChamado'

const CAMPO_LABEL: Record<string, string> = {
  nome_contato: 'nome', telefone: 'telefone', cep: 'CEP', logradouro: 'rua', numero_endereco: 'número',
  complemento: 'complemento', bairro: 'bairro', cidade: 'cidade', uf: 'UF', referencia: 'referência',
  problema: 'problema', agendado_data: 'data agendada', agendado_hora: 'hora agendada', tecnico_id: 'técnico',
  valor_orcamento: 'valor do orçamento', motivo_id: 'motivo', motivo_obs: 'obs. do motivo', parceiro: 'parceiro',
  valor_terceirizado: 'valor terceirizado', percentual_terceirizado: '% terceirizado', observacoes: 'observações',
  canal: 'canal', data_contato: 'data do contato', hora_contato: 'hora do contato', turno_manual: 'turno',
  romaneio_enviado_em: 'romaneio enviado', cliente_id: 'cliente', pos_venda: 'pós-venda',
}

export default async function ChamadoPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams])
  const { sb, cad, sessao } = await carregarApp()
  const dados = await obterChamado(sb, id)
  if (!dados) notFound()
  const { chamado: c, historico, os } = dados

  const praca = cad.pracas.find((x) => x.id === c.praca_id)
  const marca = cad.marcas.find((x) => x.id === c.marca_id)
  const regiao = cad.regioes.find((x) => x.id === c.regiao_id)
  const tecnico = cad.tecnicos.find((x) => x.id === c.tecnico_id)
  const motivo = cad.motivos.find((x) => x.id === c.motivo_id)
  const tecnicosPraca = cad.tecnicos.filter((t) => !t.praca_id || t.praca_id === c.praca_id).map((t) => ({ id: t.id, nome: t.nome }))
  const podeExcluir = sessao.gestor || c.atendente_id === sessao.userId
  const wa = c.telefone ? linkWhatsappCliente(c.telefone) : null
  const mapa = linkMapa(c)

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/chamados" className="text-sm text-[var(--foreground-soft)] hover:underline">← Chamados</Link>
          <h1 className="text-xl font-bold">{c.nome_contato || 'Sem nome'}</h1>
          <StatusBadge status={c.status} />
          <span className="font-mono text-xs text-[var(--foreground-soft)]">{c.numero}</span>
          <span className="rounded-full bg-[var(--sidebar-bg)] px-3 py-1 text-xs font-semibold text-white">
            {praca?.nome} · {marca?.nome_curto}{regiao ? ` · ${regiao.nome}` : ''}
          </span>
        </div>

        <Card titulo="Cliente e endereço" acao={<EditarChamado chamado={c} />}>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-[var(--foreground-soft)]">Telefone</dt>
              <dd>{formataTelefone(c.telefone) || '—'} {wa && <a href={wa} target="_blank" className="ml-2 text-xs text-[var(--positive)] underline">abrir WhatsApp</a>}</dd></div>
            <div><dt className="text-xs text-[var(--foreground-soft)]">Problema</dt><dd>{c.problema || '—'}</dd></div>
            <div className="sm:col-span-2"><dt className="text-xs text-[var(--foreground-soft)]">Endereço</dt>
              <dd>{enderecoCompleto(c) || '—'} {mapa && <a href={mapa} target="_blank" className="ml-2 text-xs underline">mapa</a>}</dd></div>
            <div><dt className="text-xs text-[var(--foreground-soft)]">Contato</dt>
              <dd>{dataBR(c.data_contato)} {c.hora_contato.slice(0, 5)} · {c.canal === 'whatsapp' ? 'WhatsApp' : 'Ligação'} · {TURNO_LABEL[c.turno]}</dd></div>
            <div><dt className="text-xs text-[var(--foreground-soft)]">Atendente</dt><dd>{c.atendente_nome || '—'}</dd></div>
            {c.observacoes && <div className="sm:col-span-2"><dt className="text-xs text-[var(--foreground-soft)]">Observações</dt><dd className="whitespace-pre-wrap">{c.observacoes}</dd></div>}
            {c.cliente_id && <div><dt className="text-xs text-[var(--foreground-soft)]">Cadastro</dt><dd><Link href={`/clientes/${c.cliente_id}`} className="underline">ver histórico do cliente</Link></dd></div>}
          </dl>
        </Card>

        <Card titulo="Situação">
          <dl className="mb-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
            {c.agendado_data && <div><dt className="text-xs text-[var(--foreground-soft)]">Agendado</dt><dd>{dataBR(c.agendado_data)} {c.agendado_hora?.slice(0, 5)}</dd></div>}
            {c.tecnico_id && <div><dt className="text-xs text-[var(--foreground-soft)]">Técnico</dt><dd>{tecnico?.nome}</dd></div>}
            {c.valor_orcamento != null && <div><dt className="text-xs text-[var(--foreground-soft)]">Orçamento</dt><dd>{formataDinheiro(c.valor_orcamento)}</dd></div>}
            {(motivo || c.motivo_obs) && <div className="sm:col-span-2"><dt className="text-xs text-[var(--foreground-soft)]">Motivo</dt><dd>{[motivo?.nome, c.motivo_obs].filter(Boolean).join(' — ')}</dd></div>}
            {c.status === 'terceirizado' && (
              <div className="sm:col-span-3"><dt className="text-xs text-[var(--foreground-soft)]">Terceirizado</dt>
                <dd>{c.parceiro || 'parceiro não informado'}{c.valor_terceirizado != null && ` · serviço ${formataDinheiro(c.valor_terceirizado)} · nossa parte (${c.percentual_terceirizado}%) ${formataDinheiro(c.receita_terceirizado)}`}</dd></div>
            )}
          </dl>
          <AcoesChamado
            chamado={c}
            tecnicos={tecnicosPraca}
            motivos={cad.motivos.map((m) => ({ id: m.id, nome: m.nome, status: m.status }))}
            hoje={hojeSP()}
            podeExcluir={podeExcluir}
          />
        </Card>

        {(c.status === 'executado' || os || ['agendado', 'no_local'].includes(c.status)) && (
          <OsEditor
            chamadoId={c.id}
            os={os}
            servicos={cad.servicos}
            tecnicos={tecnicosPraca}
            tecnicoPadrao={c.tecnico_id}
            problema={c.problema}
            dataPadrao={c.agendado_data ?? hojeSP()}
            abrir={c.status === 'executado' && !os}
          />
        )}
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
        {c.agendado_data && (
          <Romaneio chamadoId={c.id} enviadoEm={c.romaneio_enviado_em} destaque={sp.romaneio === '1'} {...romaneioDoChamado(c, cad, sessao.empresa, sessao.profile.nome)} />
        )}
        <Card titulo="Histórico">
          <ol className="flex flex-col gap-2 text-xs" data-testid="historico">
            {historico.map((h) => (
              <li key={h.id} className="border-l-2 border-[var(--border)] pl-2">
                <div className="text-[var(--foreground-soft)]">{new Date(h.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })} · {h.usuario_nome || 'sistema'}</div>
                <div>
                  {h.acao === 'criado' && <>Criou como <b>{STATUS_LABEL[h.para as keyof typeof STATUS_LABEL] ?? h.para}</b></>}
                  {h.acao === 'status' && <>{STATUS_LABEL[h.de as keyof typeof STATUS_LABEL]} → <b>{STATUS_LABEL[h.para as keyof typeof STATUS_LABEL]}</b></>}
                  {h.acao === 'editado' && <>Alterou {(h.campos ?? []).map((k) => CAMPO_LABEL[k] ?? k).join(', ')}</>}
                  {h.acao === 'os' && <>Lançou a ordem de serviço <b>{h.para}</b></>}
                  {h.acao === 'excluido' && <b>Excluiu o chamado</b>}
                  {h.acao === 'restaurado' && <b>Restaurou o chamado</b>}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </aside>
    </div>
  )
}
