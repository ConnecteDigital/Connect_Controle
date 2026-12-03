'use client'

import { useCallback, useState, useTransition } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Ban, ChevronRight, MessageCircle, Pencil, Search, Undo2, X } from 'lucide-react'
import { consultarCep, editarCliente, fichaCliente, negativarCliente } from '@/app/actions/clientes'
import { Gaveta } from '@/components/Gaveta'
import { useToast } from '@/components/Toast'
import { AreaPeek, FolhaLista, Info, InfoGrade, PeekCabecalho, PeekCorpo, PeekSecao, linhaLista, selecionarNaUrl } from '@/components/peek'
import { btn, Campo, chipFiltro, inputCls, Kbd, Ponto, StatusPill, textareaCls, Vazio } from '@/components/ui'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { dataBR } from '@/lib/domain/formato'
import { mascaraCep } from '@/lib/domain/cep'
import { formataTelefone, linkWhatsappCliente, mascaraTelefone } from '@/lib/domain/telefone'
import type { ClienteLinha, ContagemClientes, EdicaoCliente, FichaCliente, FiltroClientes } from '@/lib/db/clientes'
import type { Cliente, Marca, Praca } from '@/lib/types'

export interface TelaClientesProps {
  clientes: ClienteLinha[]
  contagem: ContagemClientes
  filtro: FiltroClientes
  q?: string
  /** yyyy-mm-dd (fuso de SP) */
  hoje: string
  /** pode editar/negativar (master e atendente) */
  podeEditar: boolean
  pracas: Pick<Praca, 'id' | 'nome'>[]
  marcas: Pick<Marca, 'id' | 'nome_curto' | 'cor'>[]
  idInicial?: string | null
  fichasIniciais?: Record<string, FichaCliente>
}

const FILTROS: { v: FiltroClientes; l: string }[] = [
  { v: 'todos', l: 'Todos' },
  { v: 'negativados', l: 'Negativados' },
  { v: 'recorrentes', l: 'Recorrentes' },
]

function dias(de: string, ate: string): number {
  const a = Date.UTC(+de.slice(0, 4), +de.slice(5, 7) - 1, +de.slice(8, 10))
  const b = Date.UTC(+ate.slice(0, 4), +ate.slice(5, 7) - 1, +ate.slice(8, 10))
  return Math.round((b - a) / 86400000)
}

/** "hoje", "ontem", "há 5 dias", "12/03/2025" */
function quando(data: string | null, hoje: string): string {
  if (!data) return 'sem chamado'
  const d = dias(data, hoje)
  if (d <= 0) return 'hoje'
  if (d === 1) return 'ontem'
  if (d < 31) return `há ${d} dias`
  if (d < 365) return `há ${Math.round(d / 30)} ${Math.round(d / 30) === 1 ? 'mês' : 'meses'}`
  return dataBR(data)
}

const local = (c: Pick<Cliente, 'bairro' | 'cidade' | 'uf'>) => [c.bairro, [c.cidade, c.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')

export function TelaClientes({ clientes, contagem, filtro, q, hoje, podeEditar, pracas, marcas, idInicial = null, fichasIniciais = {} }: TelaClientesProps) {
  const toast = useToast()
  const [sel, setSel] = useState<string | null>(idInicial)
  const [fichas, setFichas] = useState<Record<string, FichaCliente | 'carregando' | 'erro'>>(fichasIniciais)
  const [editando, setEditando] = useState(false)

  const carregar = (id: string, forcar = false) => {
    if (fichas[id] && fichas[id] !== 'erro' && !forcar) return
    if (!forcar) setFichas((f) => ({ ...f, [id]: 'carregando' }))
    fichaCliente(id).then((r) => {
      if (!r.ok) toast(r.erro, { tipo: 'erro' })
      setFichas((f) => ({ ...f, [id]: r.ok && r.data ? r.data : 'erro' }))
    })
  }
  const abrir = (id: string) => { setSel(id); selecionarNaUrl(id); carregar(id) }
  const fechar = useCallback(() => { setSel(null); selecionarNaUrl(null) }, [])
  /** depois de editar/negativar: atualiza a ficha aberta na hora */
  const trocarCliente = (c: Cliente) => setFichas((f) => {
    const atual = f[c.id]
    return typeof atual === 'object' ? { ...f, [c.id]: { ...atual, cliente: c } } : f
  })

  const linha = clientes.find((c) => c.id === sel)
  const ficha = sel ? fichas[sel] : undefined
  const link = (mudar: Record<string, string | null>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries({ f: filtro === 'todos' ? null : filtro, q: q ?? null, ...mudar })) if (v) p.set(k, v)
    const s = p.toString()
    return `/clientes${s ? `?${s}` : ''}`
  }
  const conta = (v: FiltroClientes) => contagem[v]

  const lista = (
    <FolhaLista
      titulo="Clientes"
      sub={<span className="num">{contagem.todos != null ? `${contagem.todos.toLocaleString('pt-BR')} na rede` : 'Toda a rede'}{q ? ` · ${clientes.length} para “${q}”` : ''}</span>}
      direita={
        <form action="/clientes" className="relative w-full sm:w-72" role="search">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          {filtro !== 'todos' && <input type="hidden" name="f" value={filtro} />}
          <input name="q" defaultValue={q} placeholder="Nome, telefone, bairro ou nº da OS" aria-label="Buscar cliente"
            className={`${inputCls} rounded-full pl-9 ${q ? 'pr-9' : ''}`} />
          {q && <Link href={link({ q: null })} aria-label="Limpar busca" className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-faint hover:bg-hover hover:text-fg"><X size={14} /></Link>}
        </form>
      }
      filtros={FILTROS.map((f) => (
        <Link key={f.v} href={link({ f: f.v === 'todos' ? null : f.v })} scroll={false} className={chipFiltro(filtro === f.v)}>
          {f.v === 'negativados' && <span className={`size-1.5 rounded-full ${filtro === f.v ? 'bg-current' : 'bg-negative'}`} />}
          {f.l}{f.v === 'recorrentes' && <span className="hidden sm:inline"> (2+ chamados)</span>}
          {conta(f.v) != null && <em className="num not-italic opacity-60">{conta(f.v)!.toLocaleString('pt-BR')}</em>}
        </Link>
      ))}
    >
      {clientes.length === 0 ? (
        <Vazio titulo={q ? 'Ninguém encontrado' : 'Nenhum cliente aqui'}>
          {q ? 'Tente parte do nome, os últimos dígitos do telefone ou o bairro.' : 'Os clientes são criados junto com os chamados.'}
        </Vazio>
      ) : (
        <>
          <div className="hidden grid-cols-[58px_minmax(0,1.3fr)_minmax(0,1fr)_76px_104px] gap-3.5 px-2.5 pb-1.5 pt-1 text-[11px] font-medium text-faint md:grid">
            <span>Nº OS</span><span>Cliente</span><span>Onde</span><span className="text-right">Chamados</span><span className="text-right">Último contato</span>
          </div>
          <ul className="flex flex-col gap-px">
            {clientes.map((c) => (
              <li key={c.id}>
                <div role="button" tabIndex={0} onClick={() => abrir(c.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(c.id) } }}
                  className={`${linhaLista(c.id === sel)} grid grid-cols-[58px_minmax(0,1fr)_auto] items-center gap-3 md:grid-cols-[58px_minmax(0,1.3fr)_minmax(0,1fr)_76px_104px] md:gap-3.5`}>
                  <NumeroCliente numero={c.ultimo_numero} negativado={c.negativado} />
                  <span className="min-w-0">
                    <b className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold">
                      <span className="truncate">{c.nome}</span>
                      {c.negativado && <AlertTriangle size={13} className="shrink-0 text-negative" aria-label="Negativado" />}
                    </b>
                    <span className="num block truncate text-[12px] text-soft">
                      {c.telefone ? formataTelefone(c.telefone) : 'sem telefone'}
                      <span className="md:hidden">{c.bairro ? ` · ${c.bairro}` : ''}</span>
                    </span>
                  </span>
                  <span className="hidden min-w-0 text-[13px] md:block">
                    <span className="block truncate">{c.bairro || <span className="text-faint">—</span>}</span>
                    <span className="block truncate text-[12px] text-soft">{[c.cidade, c.uf].filter(Boolean).join('/') || ' '}</span>
                  </span>
                  <span className="text-right">
                    <b className="num block text-[13px] font-semibold md:text-[14px]">
                      {c.chamados_qtd}<span className="font-normal text-soft md:hidden"> {c.chamados_qtd === 1 ? 'chamado' : 'chamados'}</span>
                    </b>
                    <span className="num block text-[12px] text-soft md:hidden">{quando(c.ultimo_contato, hoje)}</span>
                    {c.chamados_qtd >= 2 && <span className="hidden text-[11.5px] text-faint md:block">recorrente</span>}
                  </span>
                  <span className="num hidden text-right text-[12.5px] md:block">
                    <span className="block">{quando(c.ultimo_contato, hoje)}</span>
                    {c.ultimo_contato && <span className="block text-[11.5px] text-faint">{dataBR(c.ultimo_contato)}</span>}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {clientes.length >= 120 && <p className="px-2.5 pt-3 text-center text-[12px] text-faint">Mostrando os {clientes.length} mais recentes. Use a busca para achar outros.</p>}
        </>
      )}
    </FolhaLista>
  )

  const peek = sel && (
    <PainelCliente key={sel} linha={linha} ficha={ficha} podeEditar={podeEditar} pracas={pracas} marcas={marcas} hoje={hoje}
      aoFechar={fechar} aoEditar={() => setEditando(true)} aoTrocar={trocarCliente} aoTentarDeNovo={() => carregar(sel, true)} />
  )

  return (
    <>
      <AreaPeek lista={lista} peek={peek} aberto={!!sel} aoFechar={fechar} />
      {typeof ficha === 'object' && (
        <EditarCliente key={ficha.cliente.id + editando} aberto={editando} cliente={ficha.cliente}
          aoFechar={() => setEditando(false)} aoSalvar={(c) => { trocarCliente(c); setEditando(false); toast('Cliente atualizado') }} />
      )}
    </>
  )
}

/* ------------------------------------------------------------------ painel */

function PainelCliente({ linha, ficha, podeEditar, pracas, marcas, hoje, aoFechar, aoEditar, aoTrocar, aoTentarDeNovo }: {
  linha: ClienteLinha | undefined
  ficha: FichaCliente | 'carregando' | 'erro' | undefined
  podeEditar: boolean
  pracas: Pick<Praca, 'id' | 'nome'>[]
  marcas: Pick<Marca, 'id' | 'nome_curto' | 'cor'>[]
  hoje: string
  aoFechar: () => void
  aoEditar: () => void
  aoTrocar: (c: Cliente) => void
  aoTentarDeNovo: () => void
}) {
  const f = typeof ficha === 'object' ? ficha : null
  const c = f?.cliente ?? linha
  if (!c) {
    return (
      <>
        <PeekCabecalho titulo="Cliente" aoFechar={aoFechar} />
        <PeekCorpo><Carregando erro={ficha === 'erro'} aoTentarDeNovo={aoTentarDeNovo} /></PeekCorpo>
      </>
    )
  }
  const chamados = f?.chamados ?? []
  const faturado = chamados.reduce((s, ch) => s + (ch.valor ?? 0), 0)
  const executados = chamados.filter((ch) => ch.status === 'executado').length
  const wa = c.telefone ? linkWhatsappCliente(c.telefone) : null
  const rua = [c.logradouro, c.numero].filter(Boolean).join(', ')
  const endereco = [rua, c.complemento].filter(Boolean).join(' — ')
  const nomePraca = (id: string) => pracas.find((p) => p.id === id)?.nome ?? '—'
  const marca = (id: string) => marcas.find((m) => m.id === id)

  return (
    <>
      <PeekCabecalho titulo={c.nome} aoFechar={aoFechar}
        sub={<span className="num">Cliente desde {dataBR(c.created_at).slice(3)} · {linha?.chamados_qtd ?? chamados.length} {(linha?.chamados_qtd ?? chamados.length) === 1 ? 'chamado' : 'chamados'}{linha?.ultimo_contato ? ` · último ${quando(linha.ultimo_contato, hoje)}` : ''}</span>} />
      <PeekCorpo>
        <AnimatePresence initial={false}>
          {c.negativado && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div role="note" className="mx-3.5 mb-3 flex gap-2.5 rounded-[20px] bg-[color-mix(in_srgb,var(--negative)_8%,transparent)] px-3.5 py-3 text-[12.5px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--negative)_22%,transparent)]">
                <AlertTriangle size={16} className="mt-px shrink-0 text-negative" />
                <div className="min-w-0">
                  <p className="font-semibold text-negative">Cliente negativado</p>
                  <p className="mt-0.5 whitespace-pre-line text-fg">{c.motivo_negativo || <span className="text-soft">Sem motivo registrado.</span>}</p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex flex-wrap gap-2 px-3.5">
          {wa && <a href={wa} target="_blank" rel="noreferrer" className={`${btn.secundario} flex-1`}><MessageCircle size={15} /> WhatsApp</a>}
          {podeEditar && f && <button type="button" onClick={aoEditar} className={`${btn.secundario} flex-1`}><Pencil size={14} /> Editar</button>}
        </div>
        {podeEditar && f && <Negativar cliente={f.cliente} aoTrocar={aoTrocar} />}

        <div className="mt-4 grid grid-cols-3 gap-2 px-3.5">
          <Mini rotulo="Chamados" valor={linha?.chamados_qtd ?? chamados.length} />
          <Mini rotulo="Executados" valor={f ? executados : '—'} />
          <Mini rotulo="Faturado" valor={f ? formataDinheiro(faturado).replace(/,00$/, '') : '—'} />
        </div>

        <InfoGrade>
          <Info rotulo="Telefone"><span className="num">{c.telefone ? formataTelefone(c.telefone) : '—'}</span></Info>
          <Info rotulo="Outro telefone"><span className="num">{c.telefone2 ? formataTelefone(c.telefone2) : '—'}</span></Info>
          {(c.email || c.cpf_cnpj) && <>
            <Info rotulo="E-mail"><span className="break-all">{c.email || '—'}</span></Info>
            <Info rotulo="CPF/CNPJ"><span className="num">{c.cpf_cnpj || '—'}</span></Info>
          </>}
          <Info rotulo="Endereço" largo>
            {endereco || local(c) ? <>{endereco && <span className="block">{endereco}</span>}<span className="block text-[12.5px] font-normal text-soft">{[local(c), c.cep].filter(Boolean).join(' · ')}</span></> : '—'}
            {c.referencia && <span className="block text-[12px] font-normal text-faint">Ref.: {c.referencia}</span>}
          </Info>
          {c.observacoes && <Info rotulo="Observações" largo><span className="whitespace-pre-line font-normal">{c.observacoes}</span></Info>}
        </InfoGrade>

        <PeekSecao titulo={`Histórico${chamados.length ? ` · ${chamados.length}` : ''}`} acao={<span className="text-[11.5px] text-faint">todas as praças</span>}>
          {!f ? (
            <Carregando erro={ficha === 'erro'} aoTentarDeNovo={aoTentarDeNovo} />
          ) : chamados.length === 0 ? (
            <p className="px-[22px] pb-2 text-[12.5px] text-faint">Nenhum chamado ainda.</p>
          ) : (
            <ul className="px-3.5">
              {chamados.map((ch, i) => {
                const m = marca(ch.marca_id)
                return (
                  <motion.li key={ch.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.025 }}>
                    <Link href={`/chamados?id=${ch.id}`}
                      className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-2xl px-2 py-2.5 transition-colors hover:bg-surface-2">
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <b className="truncate text-[13px] font-semibold">{ch.problema || 'Sem problema informado'}</b>
                        </span>
                        <span className="num mt-0.5 flex min-w-0 items-center gap-1.5 text-[11.5px] text-soft">
                          <span className="shrink-0">{dataBR(ch.data_contato)}</span>
                          <span className="text-faint">·</span>
                          <Ponto cor={m?.cor} />
                          <span className="truncate">{nomePraca(ch.praca_id)} · {m?.nome_curto ?? '—'}</span>
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <StatusPill status={ch.status} />
                        <span className="num flex items-center gap-1 text-[12px] font-semibold">
                          {ch.valor != null ? formataDinheiro(ch.valor) : <span className="font-normal text-faint">{ch.numero}</span>}
                          <ChevronRight size={13} className="text-faint transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </span>
                    </Link>
                  </motion.li>
                )
              })}
            </ul>
          )}
        </PeekSecao>
      </PeekCorpo>
    </>
  )
}

function Mini({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-[18px] bg-surface-2 px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--border)]">
      <p className="text-[11px] text-soft">{rotulo}</p>
      <p className="num truncate font-display text-[19px] font-bold leading-tight tracking-[-0.03em]">{valor}</p>
    </div>
  )
}

function Carregando({ erro, aoTentarDeNovo }: { erro: boolean; aoTentarDeNovo: () => void }) {
  if (erro) {
    return (
      <div className="px-[22px] py-3 text-[12.5px] text-soft">
        Não deu para carregar a ficha. <button type="button" className="font-semibold text-primary-ink hover:underline" onClick={aoTentarDeNovo}>Tentar de novo</button>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2 px-[22px] py-2">
      {[0, 1, 2].map((i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-chip" />)}
    </div>
  )
}

/* ------------------------------------------------------------------ negativar */

function Negativar({ cliente, aoTrocar }: { cliente: Cliente; aoTrocar: (c: Cliente) => void }) {
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState(cliente.motivo_negativo ?? '')

  const aplicar = (negativar: boolean, motivo?: string, aviso?: (c: Cliente) => void) => start(async () => {
    const r = await negativarCliente(cliente.id, negativar, motivo)
    if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
    setAberto(false)
    aoTrocar(r.data)
    aviso?.(r.data)
  })
  const confirmar = () => {
    const m = texto.trim()
    if (!m) { toast('Escreva o motivo para negativar.', { tipo: 'erro' }); return }
    aplicar(true, m, () => toast('Cliente negativado. O alerta aparece no próximo contato.'))
  }

  if (cliente.negativado) {
    const anterior = cliente.motivo_negativo ?? undefined
    return (
      <div className="mt-2 px-3.5">
        <button type="button" disabled={pendente} className={`${btn.secundario} w-full`}
          onClick={() => aplicar(false, undefined, () => toast('Negativação removida', {
            acao: { label: 'Desfazer', fazer: () => aplicar(true, anterior, () => toast('Negativação restaurada')) },
          }))}>
          <Undo2 size={15} /> {pendente ? 'Salvando…' : 'Remover negativação'}
        </button>
      </div>
    )
  }

  return (
    <div className="mt-2 px-3.5">
      <AnimatePresence initial={false} mode="popLayout">
        {!aberto ? (
          <motion.button key="b" type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className={`${btn.fantasma} w-full text-negative hover:bg-[color-mix(in_srgb,var(--negative)_9%,transparent)] hover:text-negative`} onClick={() => setAberto(true)}>
            <Ban size={14} /> Negativar cliente
          </motion.button>
        ) : (
          <motion.form key="f" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="flex flex-col gap-2 rounded-[20px] bg-surface-2 p-3 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--negative)_25%,transparent)]"
            onSubmit={(e) => { e.preventDefault(); confirmar() }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAberto(false) }
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); confirmar() }
            }}>
            <label htmlFor={`motivo-${cliente.id}`} className="text-[12px] font-semibold text-soft">Motivo da negativação</label>
            <textarea id={`motivo-${cliente.id}`} autoFocus rows={3} value={texto} onChange={(e) => setTexto(e.target.value)}
              placeholder="Ex.: não pagou o serviço de 12/10; ameaçou o técnico…" className={textareaCls} />
            <p className="text-[11.5px] text-faint">Quem atender este telefone verá um alerta vermelho com esse motivo.</p>
            <div className="flex items-center justify-end gap-2">
              <button type="button" className={btn.fantasma} onClick={() => setAberto(false)} disabled={pendente}>Cancelar</button>
              <button type="submit" disabled={pendente || !texto.trim()} className={btn.perigo}>
                {pendente ? 'Salvando…' : 'Negativar'} <span className="hidden sm:inline"><Kbd>Ctrl ↵</Kbd></span>
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ------------------------------------------------------------------ editar */

type Form = Required<Pick<EdicaoCliente, 'nome' | 'telefone' | 'telefone2' | 'email' | 'cpf_cnpj' | 'cep' | 'logradouro' | 'numero' | 'complemento' | 'bairro' | 'cidade' | 'uf' | 'referencia' | 'observacoes'>>

function EditarCliente({ aberto, cliente, aoFechar, aoSalvar }: { aberto: boolean; cliente: Cliente; aoFechar: () => void; aoSalvar: (c: Cliente) => void }) {
  const toast = useToast()
  const [pendente, start] = useTransition()
  const inicial: Form = {
    nome: cliente.nome, telefone: formataTelefone(cliente.telefone) || null, telefone2: formataTelefone(cliente.telefone2) || null,
    email: cliente.email, cpf_cnpj: cliente.cpf_cnpj, cep: cliente.cep, logradouro: cliente.logradouro, numero: cliente.numero,
    complemento: cliente.complemento, bairro: cliente.bairro, cidade: cliente.cidade, uf: cliente.uf, referencia: cliente.referencia, observacoes: cliente.observacoes,
  }
  const [d, setD] = useState<Form>(inicial)
  const muda = (c: Partial<Form>) => setD((x) => ({ ...x, ...c }))
  const v = (k: keyof Form) => d[k] ?? ''

  const buscarCep = (cep: string) => {
    if (cep.replace(/\D/g, '').length !== 8) return
    consultarCep(cep).then((r) => {
      if (r.ok && r.data) setD((x) => ({ ...x, cep: r.data!.cep, logradouro: r.data!.logradouro || x.logradouro, bairro: r.data!.bairro || x.bairro, cidade: r.data!.cidade || x.cidade, uf: r.data!.uf || x.uf }))
    })
  }

  const salvar = () => start(async () => {
    if (!d.nome?.trim()) { toast('Informe o nome do cliente.', { tipo: 'erro' }); return }
    const campos = Object.fromEntries(Object.entries(d).map(([k, val]) => [k, typeof val === 'string' ? val.trim() || null : val])) as EdicaoCliente
    const r = await editarCliente(cliente.id, campos)
    if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
    aoSalvar(r.data)
  })

  return (
    <Gaveta aberta={aberto} aoFechar={aoFechar} titulo="Editar cliente" sub={cliente.nome} largura="max-w-[600px]"
      rodape={
        <div className="flex items-center justify-end gap-2">
          <button type="button" className={btn.fantasma} onClick={aoFechar}>Cancelar</button>
          <button type="submit" form="form-cliente" className={btn.tinta} disabled={pendente}>{pendente ? 'Salvando…' : 'Salvar alterações'}</button>
        </div>
      }>
      <form id="form-cliente" className="grid grid-cols-6 gap-x-3 gap-y-4 px-6 py-5" onSubmit={(e) => { e.preventDefault(); salvar() }}>
        <Campo label="Nome" className="col-span-6"><input className={inputCls} value={v('nome')} onChange={(e) => muda({ nome: e.target.value })} /></Campo>
        <Campo label="Telefone" className="col-span-3"><input className={`${inputCls} num`} inputMode="tel" value={v('telefone')} onChange={(e) => muda({ telefone: mascaraTelefone(e.target.value) })} /></Campo>
        <Campo label="Outro telefone" className="col-span-3"><input className={`${inputCls} num`} inputMode="tel" value={v('telefone2')} onChange={(e) => muda({ telefone2: mascaraTelefone(e.target.value) })} /></Campo>
        <Campo label="E-mail" className="col-span-6 sm:col-span-4"><input className={inputCls} type="email" value={v('email')} onChange={(e) => muda({ email: e.target.value })} /></Campo>
        <Campo label="CPF/CNPJ" className="col-span-6 sm:col-span-2"><input className={`${inputCls} num`} value={v('cpf_cnpj')} onChange={(e) => muda({ cpf_cnpj: e.target.value })} /></Campo>
        <Campo label="CEP" className="col-span-2" dica="Preenche o endereço"><input className={`${inputCls} num`} inputMode="numeric" value={v('cep')}
          onChange={(e) => { const c = mascaraCep(e.target.value); muda({ cep: c }); buscarCep(c) }} /></Campo>
        <Campo label="Rua" className="col-span-4"><input className={inputCls} value={v('logradouro')} onChange={(e) => muda({ logradouro: e.target.value })} /></Campo>
        <Campo label="Número" className="col-span-2"><input className={inputCls} value={v('numero')} onChange={(e) => muda({ numero: e.target.value })} /></Campo>
        <Campo label="Complemento" className="col-span-4"><input className={inputCls} value={v('complemento')} onChange={(e) => muda({ complemento: e.target.value })} placeholder="ap, bloco, casa…" /></Campo>
        <Campo label="Bairro" className="col-span-3"><input className={inputCls} value={v('bairro')} onChange={(e) => muda({ bairro: e.target.value })} /></Campo>
        <Campo label="Cidade" className="col-span-2"><input className={inputCls} value={v('cidade')} onChange={(e) => muda({ cidade: e.target.value })} /></Campo>
        <Campo label="UF" className="col-span-1"><input className={`${inputCls} uppercase`} maxLength={2} value={v('uf')} onChange={(e) => muda({ uf: e.target.value.toUpperCase() })} /></Campo>
        <Campo label="Ponto de referência" className="col-span-6"><input className={inputCls} value={v('referencia')} onChange={(e) => muda({ referencia: e.target.value })} /></Campo>
        <Campo label="Observações" className="col-span-6"><textarea className={textareaCls} rows={3} value={v('observacoes')} onChange={(e) => muda({ observacoes: e.target.value })} /></Campo>
      </form>
    </Gaveta>
  )
}

/** Nº da última OS do cliente (ou do último chamado, que é o mesmo número) no lugar das iniciais. */
function NumeroCliente({ numero, negativado }: { numero?: string | null; negativado: boolean }) {
  const ehOs = !!numero && /^OS-/i.test(numero)
  const cor = negativado ? 'var(--negative)' : ehOs ? 'var(--st-executado)' : 'var(--st-chamado)'
  const n = numero?.replace(/^(OS|CH)-/i, '') ?? ''
  return (
    <span className={`num grid h-9 w-[58px] shrink-0 place-items-center rounded-xl font-bold tracking-[-0.01em] ${n.length > 5 ? 'text-[11px]' : 'text-[12px]'}`}
      style={{ color: cor, background: `color-mix(in srgb, ${cor} 12%, transparent)` }}
      title={numero ? (ehOs ? `OS ${n}` : `Chamado ${n} (ainda sem OS)`) : 'Sem chamado'}>
      {n || '—'}
    </span>
  )
}
