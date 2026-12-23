'use client'

import { useCallback, useMemo, useState, useTransition, type CSSProperties } from 'react'
import { FiltroPeriodo } from '@/components/FiltroPeriodo'
import type { ChavePeriodo } from '@/lib/domain/periodo'
import Link from 'next/link'
import { motion } from 'motion/react'
import { MessageCircle, Plus, Search, Users } from 'lucide-react'
import { criarTecnico, editarTecnico, ultimasOs } from '@/app/actions/tecnicos'
import { Gaveta } from '@/components/Gaveta'
import { useToast } from '@/components/Toast'
import { AreaPeek, FolhaLista, PeekCabecalho, PeekCorpo, PeekSecao, linhaLista, selecionarNaUrl } from '@/components/peek'
import { btn, Campo, Iniciais, inputCls, Vazio, chipFiltro } from '@/components/ui'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { dataHoraCurta } from '@/lib/domain/formato'
import { formataTelefone, linkWhatsappCliente, mascaraTelefone } from '@/lib/domain/telefone'
import { mascaraCpf } from '@/lib/domain/multas'
import type { DadosTecnico, TecnicoLinha, UltimaOs } from '@/lib/db/tecnicos'
import type { Praca, Tecnico } from '@/lib/types'
import { Editavel, InterruptorSalvo, SelecaoEditavel, Interruptor } from '../configuracoes/Editavel'

export interface TelaTecnicosProps {
  tecnicos: TecnicoLinha[]
  pracas: Pick<Praca, 'id' | 'nome'>[]
  /** complemento de frase do período: "em novembro de 2026", "no mês passado", "de 01/11 – 15/11" */
  quando?: string
  /** (antigo) "novembro de 2026" — usado se não vier `quando` */
  mes?: string
  /** período escolhido (para o filtro de datas) */
  periodo?: { chave: ChavePeriodo; de: string; ate: string }
  idInicial?: string | null
  /** últimas OS já carregadas (do técnico aberto pelo link, ou na prévia) */
  ultimasIniciais?: Record<string, UltimaOs[]>
}

const COR_TECNICO = 'var(--st-agendado)'
const pct = (n: number) => `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
const curto = (v: number) => formataDinheiro(v).replace(/,00$/, '')

export function TelaTecnicos({ tecnicos: base, pracas, quando: quandoProp, mes: mesAntigo, periodo, idInicial = null, ultimasIniciais = {} }: TelaTecnicosProps) {
  const quando = quandoProp ?? `em ${mesAntigo ?? ''}`
  const toast = useToast()
  const [sel, setSel] = useState<string | null>(idInicial)
  const [filtro, setFiltro] = useState<string>('todos')
  const [novo, setNovo] = useState(false)
  const [edits, setEdits] = useState<Record<string, Partial<Tecnico>>>({})
  const [ultimas, setUltimas] = useState<Record<string, UltimaOs[] | 'carregando'>>(ultimasIniciais)

  const tecnicos = useMemo(() => base.map((t) => ({ ...t, ...edits[t.id] })), [base, edits])
  const nomePraca = useCallback((id: string | null) => pracas.find((p) => p.id === id)?.nome ?? 'Sem praça', [pracas])

  const [busca, setBusca] = useState('')
  const ativos = tecnicos.filter((t) => t.ativo)
  const inativos = tecnicos.filter((t) => !t.ativo)
  const daBase = (t: TecnicoLinha, id: string) => (t.praca_id ?? '') === id || (!!id && !!t.pracas_extra?.includes(id))
  const sa = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const b = sa(busca.trim())
  // com busca: procura em todos (ativos primeiro); numa base: os ativos dela e, embaixo, os inativos dela (para reativar)
  const visiveis = b ? [...ativos, ...inativos].filter((t) => sa(t.nome).includes(b))
    : filtro === 'todos' ? ativos : filtro === 'inativos' ? inativos
    : [...ativos.filter((t) => daBase(t, filtro)), ...inativos.filter((t) => daBase(t, filtro))]
  const faturadoMes = ativos.reduce((s, t) => s + t.numeros.faturado, 0)
  const atual = tecnicos.find((t) => t.id === sel) ?? null

  const carregarUltimas = (id: string) => {
    if (ultimas[id]) return
    setUltimas((u) => ({ ...u, [id]: 'carregando' }))
    ultimasOs(id).then((r) => setUltimas((u) => ({ ...u, [id]: r.ok ? r.data : [] })))
  }
  const abrir = (id: string | null) => {
    setSel(id)
    selecionarNaUrl(id)
    if (id) carregarUltimas(id)
  }
  const fechar = useCallback(() => { setSel(null); selecionarNaUrl(null) }, [])

  /** salva um campo e mantém a tela atualizada mesmo antes do servidor responder */
  const salvarCampo = async (id: string, campos: Partial<DadosTecnico>) => {
    const r = await editarTecnico(id, campos)
    if (r.ok) setEdits((e) => ({ ...e, [id]: { ...e[id], ...campos } }))
    return r.ok ? { ok: true as const } : r
  }

  const porPraca = pracas.map((p) => ({ ...p, n: ativos.filter((t) => daBase(t, p.id)).length })).filter((p) => p.n > 0 || inativos.some((t) => daBase(t, p.id)))
  const semPraca = ativos.filter((t) => !t.praca_id).length

  const lista = (
    <FolhaLista
      titulo="Técnicos"
      sub={<span className="num">{ativos.length} ativos · {curto(faturadoMes)} faturado {quando}</span>}
      direita={
        <div className="flex flex-wrap items-center gap-2">
          {periodo && <FiltroPeriodo chave={periodo.chave} de={periodo.de} ate={periodo.ate} />}
          <label className="relative w-40">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar técnico" aria-label="Buscar técnico"
              className="h-8 w-full rounded-full bg-chip pl-7 pr-3 text-[12.5px] text-fg outline-none placeholder:text-faint focus:bg-surface focus:shadow-[0_0_0_1px_var(--border-strong)]" />
          </label>
          <button type="button" className={btn.primario} onClick={() => setNovo(true)}><Plus size={16} strokeWidth={2.4} /> Novo técnico</button>
        </div>
      }
      filtros={
        <>
          <button type="button" className={chipFiltro(filtro === 'todos')} onClick={() => setFiltro('todos')}>Todos <em className="num not-italic opacity-60">{ativos.length}</em></button>
          {porPraca.map((p) => (
            <button key={p.id} type="button" className={chipFiltro(filtro === p.id)} onClick={() => setFiltro(p.id)}>{p.nome} <em className="num not-italic opacity-60">{p.n}</em></button>
          ))}
          {semPraca > 0 && <button type="button" className={chipFiltro(filtro === '')} onClick={() => setFiltro('')}>Sem praça <em className="num not-italic opacity-60">{semPraca}</em></button>}
          {inativos.length > 0 && <button type="button" className={chipFiltro(filtro === 'inativos')} onClick={() => setFiltro('inativos')}>Inativos <em className="num not-italic opacity-60">{inativos.length}</em></button>}
        </>
      }
    >
      {visiveis.length === 0 ? (
        <Vazio titulo={tecnicos.length ? 'Ninguém aqui' : 'Nenhum técnico cadastrado'}
          acao={!tecnicos.length && <button type="button" className={btn.secundario} onClick={() => setNovo(true)}><Plus size={15} /> Cadastrar o primeiro</button>}>
          {tecnicos.length ? 'Nenhum técnico neste filtro.' : 'Cadastre os técnicos para agendar chamados e calcular comissões.'}
        </Vazio>
      ) : (
        <>
          <div className="hidden grid-cols-[36px_minmax(0,1.4fr)_minmax(0,1fr)_84px_120px_96px] gap-3.5 px-2.5 pb-1.5 pt-1 text-[11px] font-medium text-faint md:grid">
            <span /><span>Técnico</span><span>Praça</span><span className="text-right">No mês</span><span className="text-right">Faturado</span><span className="text-right">A pagar</span>
          </div>
          <ul className="flex flex-col gap-px">
            {visiveis.map((t) => (
              <li key={t.id}>
                <div role="button" tabIndex={0} onClick={() => abrir(t.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(t.id) } }}
                  className={`${linhaLista(t.id === sel)} grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 md:grid-cols-[36px_minmax(0,1.4fr)_minmax(0,1fr)_84px_120px_96px] md:gap-3.5 ${t.ativo ? '' : 'opacity-60'}`}>
                  <Iniciais nome={t.nome} cor={t.ativo ? COR_TECNICO : undefined} />
                  <span className="min-w-0">
                    <b className="flex min-w-0 items-center gap-2 text-[14px] font-semibold"><span className="truncate">{t.nome}</span>
                      {!t.ativo && <span className="pill shrink-0" style={{ '--st': 'var(--st-chamado)' } as CSSProperties}>Inativo</span>}</b>
                    <span className="num block truncate text-[12px] text-soft">
                      <span className="md:hidden">{nomePraca(t.praca_id)}{t.pracas_extra?.length ? ` + ${t.pracas_extra.map(nomePraca).join(', ')}` : ''} · </span>{t.telefone ? formataTelefone(t.telefone) : 'sem telefone'}
                    </span>
                  </span>
                  <span className="hidden min-w-0 md:block">
                    <span className="block truncate text-[13px]">{nomePraca(t.praca_id)}{t.pracas_extra?.length ? <span className="text-soft"> + {t.pracas_extra.map(nomePraca).join(', ')}</span> : null}</span>
                    <span className="num block text-[12px] text-soft">comissão {pct(t.percentual_comissao)}</span>
                  </span>
                  <span className="hidden text-right md:block">
                    <b className="num block text-[12.5px] font-semibold">{t.numeros.executadas} OS</b>
                    <span className="num block text-[12px] text-soft">{t.numeros.visitas} visitas</span>
                  </span>
                  <span className="text-right">
                    <b className="num block text-[13px] font-semibold">{curto(t.numeros.faturado)}</b>
                    <span className="num block text-[12px] text-soft"><span className="md:hidden">{t.numeros.executadas} OS · {pct(t.percentual_comissao)}</span><span className="hidden md:inline">{t.numeros.executadas ? `ticket ${curto(t.numeros.faturado / t.numeros.executadas)}` : 'sem OS'}</span></span>
                  </span>
                  <span className="hidden text-right md:block">
                    <b className={`num block text-[13px] font-semibold ${t.numeros.comissao_a_pagar > 0 ? '' : 'text-faint'}`}>{t.numeros.comissao_a_pagar > 0 ? curto(t.numeros.comissao_a_pagar) : '—'}</b>
                    <span className="block text-[12px] text-soft">{t.numeros.comissao_a_pagar > 0 ? 'de comissão' : 'em dia'}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </FolhaLista>
  )

  const peek = atual && (
    <PainelTecnico key={atual.id} t={atual} pracas={pracas} quando={quando} nomePraca={nomePraca}
      ultimas={ultimas[atual.id]} aoFechar={fechar} salvar={(c) => salvarCampo(atual.id, c)} />
  )

  return (
    <>
      <AreaPeek lista={lista} peek={peek} aberto={!!atual} aoFechar={fechar} />
      <NovoTecnico aberto={novo} pracas={pracas} aoFechar={() => setNovo(false)}
        aoCriar={(t) => { setNovo(false); toast(`${t.nome} cadastrado`); abrir(t.id) }} />
    </>
  )
}

/* ------------------------------------------------------------------ painel */

function PainelTecnico({ t, pracas, quando, nomePraca, ultimas, aoFechar, salvar }: {
  t: TecnicoLinha
  pracas: Pick<Praca, 'id' | 'nome'>[]
  quando: string
  nomePraca: (id: string | null) => string
  ultimas: UltimaOs[] | 'carregando' | undefined
  aoFechar: () => void
  salvar: (c: Partial<DadosTecnico>) => Promise<{ ok: true } | { ok: false; erro: string }>
}) {
  const toast = useToast()
  const wa = t.telefone ? linkWhatsappCliente(t.telefone) : null
  const n = t.numeros
  return (
    <>
      <PeekCabecalho titulo={t.nome} aoFechar={aoFechar}
        sub={<span className="num">{nomePraca(t.praca_id)}{t.pracas_extra?.length ? ` + ${t.pracas_extra.map(nomePraca).join(', ')}` : ''} · {pct(t.percentual_comissao)} de comissão · {t.ativo ? 'ativo' : 'inativo'}</span>} />
      <PeekCorpo>
        {/* números do mês */}
        <div className="px-3.5">
          <div className="grid grid-cols-2 gap-2">
            <Numero rotulo="Visitas" valor={n.visitas} detalhe={`agendadas ${quando.replace(/ de \d{4}$/, '')}`} />
            <Numero rotulo="Executadas" valor={n.executadas} detalhe={n.visitas ? `${Math.round((100 * n.executadas) / n.visitas)}% das visitas` : 'OS no mês'} />
            <Numero rotulo="Faturado" valor={curto(n.faturado)} detalhe={n.executadas ? `ticket ${curto(n.faturado / n.executadas)}` : 'sem OS no mês'} />
            <Numero rotulo="Comissão a pagar" valor={curto(n.comissao_a_pagar)} detalhe={`${curto(n.comissao)} gerada no mês`} destaque />
          </div>
          {(wa || t.grupo_whatsapp_url) && (
            <div className="mt-3 flex gap-2">
              {wa && <a href={wa} target="_blank" rel="noreferrer" className={`${btn.secundario} flex-1`}><MessageCircle size={15} /> WhatsApp</a>}
              {t.grupo_whatsapp_url && <a href={t.grupo_whatsapp_url} target="_blank" rel="noreferrer" className={`${btn.secundario} flex-1`}><Users size={15} /> Grupo do romaneio</a>}
            </div>
          )}
        </div>

        {/* dados editáveis */}
        <div className="mt-4">
          <PeekSecao titulo="Dados" acao={<span className="text-[11.5px] text-faint">clique para editar</span>}>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 px-[22px] pb-4">
              <Editavel rotulo="Nome" valor={t.nome} aoSalvar={(v) => salvar({ nome: v })} />
              <Editavel rotulo="Telefone" tipo="tel" valor={t.telefone ? formataTelefone(t.telefone) : ''} placeholder="(21) 90000-0000"
                formatar={mascaraTelefone} aoSalvar={(v) => salvar({ telefone: v })} />
              <SelecaoEditavel rotulo="Praça" valor={t.praca_id ?? ''} vazio="Sem praça" opcoes={pracas.map((p) => ({ v: p.id, l: p.nome }))}
                aoSalvar={(v) => salvar({ praca_id: v || null })} />
              <Editavel rotulo="Comissão" tipo="number" valor={String(t.percentual_comissao)} sufixo="%" className="max-w-[88px]"
                aoSalvar={(v) => salvar({ percentual_comissao: Number(v.replace(',', '.')) })} />
              <Editavel rotulo="CPF" valor={t.cpf ?? ''} placeholder="000.000.000-00" formatar={mascaraCpf} aoSalvar={(v) => salvar({ cpf: v })} />
              <Editavel rotulo="CNH (opcional)" valor={t.cnh ?? ''} placeholder="Nº de registro" aoSalvar={(v) => salvar({ cnh: v })} />
              <Editavel largo rotulo="Link do grupo de WhatsApp (romaneio)" tipo="url" valor={t.grupo_whatsapp_url ?? ''}
                placeholder="https://chat.whatsapp.com/…" aoSalvar={(v) => salvar({ grupo_whatsapp_url: v })} inputClassName="text-[13px]" />
              <div className="col-span-2">
                <p className="text-[11.5px] text-soft">Atende também em <span className="text-faint">(aparece nos chamados dessas bases)</span></p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {pracas.filter((p) => p.id !== t.praca_id).map((p) => {
                    const on = !!t.pracas_extra?.includes(p.id)
                    return (
                      <button key={p.id} type="button" aria-pressed={on} className={chipFiltro(on)}
                        onClick={async () => {
                          const novo = on ? (t.pracas_extra ?? []).filter((x) => x !== p.id) : [...(t.pracas_extra ?? []), p.id]
                          const r = await salvar({ pracas_extra: novo })
                          if (!r.ok) toast(r.erro, { tipo: 'erro' })
                        }}>{on ? '✓ ' : '+ '}{p.nome}</button>
                    )
                  })}
                </div>
              </div>
              <div className="col-span-2 mt-1 flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-3.5 py-2.5 shadow-[inset_0_0_0_1px_var(--border)]">
                <span className="min-w-0">
                  <b className="block text-[13px] font-semibold">{t.ativo ? 'Ativo' : 'Inativo'}</b>
                  <span className="block text-[11.5px] text-soft">{t.ativo ? 'Aparece para agendar chamados.' : 'Não aparece para agendar; histórico fica guardado.'}</span>
                </span>
                <InterruptorSalvo ligado={t.ativo} rotulo="Técnico ativo" aoSalvar={(v) => salvar({ ativo: v })} />
              </div>
            </div>
          </PeekSecao>
        </div>

        {/* últimas OS */}
        <PeekSecao titulo="Últimas OS">
          {ultimas === 'carregando' || ultimas === undefined ? (
            <div className="flex flex-col gap-2 px-[22px] pb-2">
              {[0, 1, 2].map((i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-chip" />)}
            </div>
          ) : ultimas.length === 0 ? (
            <p className="px-[22px] pb-2 text-[12.5px] text-faint">Nenhuma OS ainda.</p>
          ) : (
            <ul className="px-3.5">
              {ultimas.map((o) => (
                <li key={o.id}>
                  <Link href={`/chamados?id=${o.chamado_id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2">
                    <span className="min-w-0">
                      <b className="block truncate text-[13px] font-semibold">{o.cliente ?? 'Cliente'}</b>
                      <span className="num block truncate text-[11.5px] text-soft">{o.numero} · {dataHoraCurta(o.data_execucao)}{o.bairro ? ` · ${o.bairro}` : ''}</span>
                    </span>
                    <span className="text-right">
                      <b className="num block text-[13px] font-semibold">{formataDinheiro(o.total)}{o.dividido && <span className="ml-1 text-[11px] font-normal text-faint" title="Serviço dividido com outro técnico: metade do valor">½</span>}</b>
                      <span className={`num block text-[11.5px] ${o.comissao_paga ? 'text-faint' : 'text-warning'}`}>
                        {o.comissao_valor > 0 ? `${formataDinheiro(o.comissao_valor)} ${o.comissao_paga ? 'pago' : 'a pagar'}` : 'sem comissão'}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </PeekSecao>
      </PeekCorpo>
    </>
  )
}

function Numero({ rotulo, valor, detalhe, destaque }: { rotulo: string; valor: React.ReactNode; detalhe?: string; destaque?: boolean }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}
      className={`min-w-0 rounded-[20px] px-3.5 py-3 ${destaque ? 'bg-ink text-on-ink' : 'bg-surface-2 shadow-[inset_0_0_0_1px_var(--border)]'}`}>
      <p className={`text-[11.5px] ${destaque ? 'text-ink-soft' : 'text-soft'}`}>{rotulo}</p>
      <p className={`num truncate font-display text-[22px] font-bold leading-tight tracking-[-0.03em] ${destaque ? 'text-primary' : ''}`}>{valor}</p>
      {detalhe && <p className={`num truncate text-[11px] ${destaque ? 'text-ink-soft' : 'text-faint'}`}>{detalhe}</p>}
    </motion.div>
  )
}

/* ------------------------------------------------------------------ novo */

function NovoTecnico({ aberto, pracas, aoFechar, aoCriar }: {
  aberto: boolean
  pracas: Pick<Praca, 'id' | 'nome'>[]
  aoFechar: () => void
  aoCriar: (t: Tecnico) => void
}) {
  const toast = useToast()
  const [pendente, start] = useTransition()
  const vazio: DadosTecnico = { nome: '', telefone: '', praca_id: pracas[0]?.id ?? null, percentual_comissao: 10, grupo_whatsapp_url: '', ativo: true }
  const [d, setD] = useState<DadosTecnico>(vazio)
  const [comissao, setComissao] = useState('10')
  const muda = (c: Partial<DadosTecnico>) => setD((x) => ({ ...x, ...c }))

  const salvar = () => start(async () => {
    const r = await criarTecnico({ ...d, percentual_comissao: Number(comissao.replace(',', '.')) })
    if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
    setD(vazio)
    setComissao('10')
    aoCriar(r.data)
  })

  return (
    <Gaveta aberta={aberto} aoFechar={aoFechar} titulo="Novo técnico" sub="Aparece na agenda e no cálculo de comissão." largura="max-w-[520px]"
      rodape={
        <div className="flex items-center justify-end gap-2">
          <button type="button" className={btn.fantasma} onClick={aoFechar}>Cancelar</button>
          <button type="submit" form="form-novo-tecnico" className={btn.primario} disabled={pendente || !d.nome.trim()}>
            {pendente ? 'Salvando…' : 'Cadastrar técnico'}
          </button>
        </div>
      }>
      <form id="form-novo-tecnico" className="grid grid-cols-2 gap-4 px-6 py-5" onSubmit={(e) => { e.preventDefault(); salvar() }}>
        <Campo label="Nome" className="col-span-2">
          <input autoFocus className={inputCls} value={d.nome} onChange={(e) => muda({ nome: e.target.value })} placeholder="Ex.: Ricardo Santos" />
        </Campo>
        <Campo label="Telefone (WhatsApp)">
          <input className={`${inputCls} num`} inputMode="tel" value={d.telefone ?? ''} onChange={(e) => muda({ telefone: mascaraTelefone(e.target.value) })} placeholder="(21) 90000-0000" />
        </Campo>
        <Campo label="Praça">
          <select className={inputCls} value={d.praca_id ?? ''} onChange={(e) => muda({ praca_id: e.target.value || null })}>
            <option value="">Sem praça</option>
            {pracas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </Campo>
        <Campo label="Comissão sobre a OS" dica="Vale para as próximas OS. As antigas guardam o % da época.">
          <div className="relative">
            <input className={`${inputCls} num pr-8`} inputMode="decimal" value={comissao} onChange={(e) => setComissao(e.target.value.replace(/[^\d.,]/g, ''))} />
            <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[13px] text-faint">%</span>
          </div>
        </Campo>
        <Campo label="Ativo" className="justify-start">
          <div className="flex h-10 items-center gap-2.5 text-[13px] text-soft">
            <Interruptor ligado={d.ativo} aoMudar={(v) => muda({ ativo: v })} rotulo="Ativo" /> {d.ativo ? 'Sim, já pode agendar' : 'Não'}
          </div>
        </Campo>
        <Campo label="Link do grupo de WhatsApp" className="col-span-2" dica="Onde a atendente manda o romaneio deste técnico.">
          <input className={inputCls} type="url" value={d.grupo_whatsapp_url ?? ''} onChange={(e) => muda({ grupo_whatsapp_url: e.target.value })} placeholder="https://chat.whatsapp.com/…" />
        </Campo>
      </form>
    </Gaveta>
  )
}
