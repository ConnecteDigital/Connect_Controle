import Link from 'next/link'
import type { CSSProperties } from 'react'
import { ExternalLink, MapPin, MessageCircle, Phone } from 'lucide-react'
import { hojeSP } from '@/lib/domain/periodo'
import { formataTelefone, linkWhatsappCliente } from '@/lib/domain/telefone'
import { dataBR, enderecoCompleto, linkMapa } from '@/lib/domain/romaneio'
import { TURNO_LABEL } from '@/lib/domain/turno'
import { STATUS_LABEL } from '@/lib/domain/status'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { haQuanto } from '@/lib/domain/formato'
import { Card, StatusPill } from '@/components/ui'
import { AcoesChamado, Funil } from './AcoesChamado'
import { Romaneio } from './Romaneio'
import { OsEditor } from './OsEditor'
import { EditarChamado } from './EditarChamado'
import type { RomaneioPronto } from '@/lib/romaneio-chamado'
import type { Cadastros } from '@/lib/db/cadastros'
import type { ChamadoCompleto } from '@/lib/db/chamados'

const CAMPO_LABEL: Record<string, string> = {
  nome_contato: 'nome', telefone: 'telefone', cep: 'CEP', logradouro: 'rua', numero_endereco: 'número',
  complemento: 'complemento', bairro: 'bairro', cidade: 'cidade', uf: 'UF', referencia: 'referência',
  problema: 'problema', agendado_data: 'data agendada', agendado_hora: 'hora agendada', tecnico_id: 'técnico',
  valor_orcamento: 'valor do orçamento', motivo_id: 'motivo', motivo_obs: 'obs. do motivo', parceiro: 'parceiro',
  valor_terceirizado: 'valor terceirizado', percentual_terceirizado: '% terceirizado', receita_terceirizado: 'receita terceirizado',
  observacoes: 'observações', canal: 'canal', data_contato: 'data do contato', hora_contato: 'hora do contato',
  turno_manual: 'turno', romaneio_enviado_em: 'romaneio enviado', cliente_id: 'cliente', pos_venda: 'pós-venda',
  regiao_manual: 'região', praca_id: 'praça', marca_id: 'marca',
}

function Info({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <dt className="text-[11.5px] font-medium text-faint">{label}</dt>
      <dd className="mt-0.5 text-[13.5px]">{children}</dd>
    </div>
  )
}

export interface DetalheProps extends ChamadoCompleto {
  cad: Pick<Cadastros, 'pracas' | 'marcas' | 'regioes' | 'tecnicos' | 'motivos' | 'servicos'>
  podeExcluir: boolean
  romaneio: RomaneioPronto | null
  destaqueRomaneio: boolean
  hoje?: string
}

/** Desenho do chamado (sem buscar dados) — usado pela página e pela prévia. */
export function DetalheChamado({ chamado: c, historico, os, cad, podeExcluir, romaneio, destaqueRomaneio, hoje = hojeSP() }: DetalheProps) {
  const praca = cad.pracas.find((x) => x.id === c.praca_id)
  const marca = cad.marcas.find((x) => x.id === c.marca_id)
  const regiao = cad.regioes.find((x) => x.id === c.regiao_id)
  const tecnico = cad.tecnicos.find((x) => x.id === c.tecnico_id)
  const motivo = cad.motivos.find((x) => x.id === c.motivo_id)
  const tecnicosPraca = cad.tecnicos.filter((t) => !t.praca_id || t.praca_id === c.praca_id).map((t) => ({ id: t.id, nome: t.nome }))
  const wa = c.telefone ? linkWhatsappCliente(c.telefone) : null
  const mapa = linkMapa(c)
  const endereco = enderecoCompleto(c)

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-4">
        {/* cabeçalho */}
        <div>
          <Link href="/chamados" className="text-[12.5px] text-soft hover:text-fg">← Chamados</Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="text-[24px] font-bold leading-tight tracking-[-0.02em]">{c.nome_contato || 'Sem nome'}</h1>
            <StatusPill status={c.status} />
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-soft">
            <span className="font-mono text-faint">{c.numero}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5">
              <span className="size-2 rounded-full" style={{ background: marca?.cor ?? undefined }} />
              {praca?.nome} · {marca?.nome_curto}{regiao ? ` · ${regiao.nome}` : ''}
            </span>
            <span>por {c.atendente_nome ?? '—'} · {haQuanto(c.created_at)}</span>
          </p>
        </div>

        {/* situação: funil + ação principal */}
        <Card>
          <div className="mb-4 overflow-x-auto"><Funil status={c.status} /></div>
          {(c.agendado_data || c.tecnico_id || c.valor_orcamento != null || motivo || c.motivo_obs || c.status === 'terceirizado') && (
            <dl className="mb-4 grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg bg-surface-2 px-4 py-3 sm:grid-cols-4">
              {c.agendado_data && <Info label="Agendado"><span className="num font-semibold">{dataBR(c.agendado_data)}{c.agendado_hora ? ` às ${c.agendado_hora.slice(0, 5)}` : ''}</span></Info>}
              {c.agendado_data && <Info label="Técnico">{tecnico?.nome ?? <span className="text-faint">a definir</span>}</Info>}
              {c.valor_orcamento != null && <Info label="Orçamento passado"><span className="num">{formataDinheiro(c.valor_orcamento)}</span></Info>}
              {(motivo || c.motivo_obs) && <Info label="Motivo" className="col-span-2">{[motivo?.nome, c.motivo_obs].filter(Boolean).join(' — ')}</Info>}
              {c.status === 'terceirizado' && (
                <Info label="Terceirizado" className="col-span-2">
                  {c.parceiro || 'parceiro não informado'}
                  {c.valor_terceirizado != null && <span className="num text-soft"> · serviço {formataDinheiro(c.valor_terceirizado)} · nossa parte ({c.percentual_terceirizado}%) <b className="text-fg">{formataDinheiro(c.receita_terceirizado)}</b></span>}
                </Info>
              )}
            </dl>
          )}
          <AcoesChamado chamado={c} tecnicos={tecnicosPraca} hoje={hoje} podeExcluir={podeExcluir}
            motivos={cad.motivos.map((m) => ({ id: m.id, nome: m.nome, status: m.status }))} />
        </Card>

        {/* cliente e endereço */}
        <Card titulo="Cliente e serviço" acao={<EditarChamado chamado={c} />}>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <Info label="Telefone">
              <span className="num font-mono">{formataTelefone(c.telefone) || '—'}</span>
              {wa && <a href={wa} target="_blank" rel="noopener" className="ml-2 inline-flex items-center gap-1 text-[12px] font-medium text-positive hover:underline"><MessageCircle size={12} /> WhatsApp</a>}
              {c.telefone && <a href={`tel:${c.telefone.replace(/\D/g, '')}`} className="ml-2 inline-flex items-center gap-1 text-[12px] text-soft hover:text-fg"><Phone size={12} /> ligar</a>}
            </Info>
            <Info label="O que entupiu">{c.problema || <span className="text-faint">não informado</span>}</Info>
            <Info label="Endereço" className="sm:col-span-2">
              {endereco || <span className="text-faint">sem endereço</span>}
              {mapa && <a href={mapa} target="_blank" rel="noopener" className="ml-2 inline-flex items-center gap-1 text-[12px] text-primary-ink hover:underline"><MapPin size={12} /> mapa</a>}
            </Info>
            <Info label="Contato chegou"><span className="num">{dataBR(c.data_contato)} {c.hora_contato.slice(0, 5)}</span> · {c.canal === 'whatsapp' ? 'WhatsApp' : 'Ligação'} · {TURNO_LABEL[c.turno]}</Info>
            {c.cliente_id && <Info label="Cadastro"><Link href={`/clientes/${c.cliente_id}`} className="inline-flex items-center gap-1 text-primary-ink hover:underline">histórico do cliente <ExternalLink size={11} /></Link></Info>}
            {c.observacoes && <Info label="Observações" className="sm:col-span-2"><span className="whitespace-pre-wrap">{c.observacoes}</span></Info>}
          </dl>
        </Card>

        {(c.status === 'executado' || os || ['agendado', 'no_local'].includes(c.status)) && (
          <OsEditor chamadoId={c.id} os={os} servicos={cad.servicos} tecnicos={tecnicosPraca} tecnicoPadrao={c.tecnico_id}
            problema={c.problema} dataPadrao={c.agendado_data ?? hoje} abrir={c.status === 'executado' && !os} />
        )}
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-7 lg:self-start">
        {romaneio && ( <Romaneio chamadoId={c.id} enviadoEm={c.romaneio_enviado_em} destaque={destaqueRomaneio} {...romaneio} />
        )}
        <Card titulo="Histórico">
          <ol className="relative flex flex-col gap-3.5 pl-4 before:absolute before:bottom-1 before:left-[3px] before:top-1 before:w-px before:bg-line" data-testid="historico">
            {historico.map((h) => {
              const st = h.acao === 'status' || h.acao === 'criado' ? h.para : null
              return (
                <li key={h.id} className="relative text-[12.5px]">
                  <span className="absolute -left-4 top-1.5 size-[7px] rounded-full ring-2 ring-surface"
                    style={{ background: st ? `var(--st-${st})` : 'var(--border-strong)' } as CSSProperties} />
                  <p>
                    {h.acao === 'criado' && <>Criou como <b>{STATUS_LABEL[h.para as keyof typeof STATUS_LABEL] ?? h.para}</b></>}
                    {h.acao === 'status' && <>{STATUS_LABEL[h.de as keyof typeof STATUS_LABEL]} → <b>{STATUS_LABEL[h.para as keyof typeof STATUS_LABEL]}</b></>}
                    {h.acao === 'editado' && <>Alterou {(h.campos ?? []).map((k) => CAMPO_LABEL[k] ?? k).join(', ')}</>}
                    {h.acao === 'os' && <>Lançou a OS <b className="font-mono">{h.para}</b></>}
                    {h.acao === 'excluido' && <b className="text-negative">Excluiu o chamado</b>}
                    {h.acao === 'restaurado' && <b>Restaurou o chamado</b>}
                  </p>
                  <p className="num text-[11.5px] text-faint">
                    {h.usuario_nome || 'sistema'} · {new Date(h.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}
                  </p>
                </li>
              )
            })}
          </ol>
        </Card>
      </aside>
    </div>
  )
}
