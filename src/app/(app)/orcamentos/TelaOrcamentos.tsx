'use client'

import { useCallback, useMemo, useState, useTransition, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowUpRight, Check, Clock, Copy, FileText, Undo2, Pencil, Plus, RotateCcw, Search, Send, X } from 'lucide-react'
import { AreaPeek, Etapas, FolhaLista, GrupoDia, Info, InfoGrade, IniciaisStatus, LinhaTempo, PeekCabecalho, PeekCorpo,
  PeekSecao, Proximo, linhaLista, selecionarNaUrl } from '@/components/peek'
import { Vazio, btn, chipFiltro, textareaCls } from '@/components/ui'
import { FiltroPeriodo } from '@/components/FiltroPeriodo'
import { useToast } from '@/components/Toast'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { formataTelefone } from '@/lib/domain/telefone'
import { COR_ORCAMENTO, ROTULO_ORCAMENTO, STATUS_ORCAMENTO, statusEfetivo, type Orcamento, type StatusOrcamento } from '@/lib/db/orcamentos'
import { aprovarOrcamento, desfazerAprovacao, marcarOrcamentoEnviado, reabrirOrcamento, recusarOrcamento, renovarValidadeOrcamento } from '@/app/actions/orcamentos'
import type { Servico } from '@/lib/types'
import { EditorOrcamento, type RascunhoOrcamento } from './EditorOrcamento'
import {
  agruparPorDia, noPeriodo, dataHoraSP, ddmm, ddmmaaaa, diaSP, dinheiroCurto, enderecoCurto, linkWhatsapp, numeroCurto, rotuloDia, semAcento, somaDias,
  type Per,
} from './comum'

/** Tinta no claro; no escuro vira pílula clara (a tinta grafite some sobre a folha). */
const tinta = `${btn.tinta} dark:bg-fg dark:text-bg`

export interface LinhaMarca { id: string; nome: string; nome_curto: string; telefone: string | null }

export interface TelaOrcamentosProps {
  orcamentos: Orcamento[]
  /** orçamento pedido no ?id= que não está no período (abre o painel mesmo assim) */
  extra?: Orcamento | null
  per: Per
  de?: string
  ate?: string
  perLabel: string
  hoje: string
  contexto: { praca_id: string; marca_id: string }
  pracaNome: string
  uf: string | null
  /** marcas da praça (nome para o texto do WhatsApp e rótulo na "praça toda") */
  marcas: LinhaMarca[]
  escopo: 'linha' | 'praca'
  podeVerPraca: boolean
  podeEditar: boolean
  servicos: Servico[]
  /** técnicos ativos da praça (o que foi ao cliente sai no PDF) */
  tecnicos?: { id: string; nome: string }[]
  problemas: string[]
  idInicial?: string | null
  statusInicial?: StatusOrcamento | null
  /** abre a gaveta: 'novo' ou id do orçamento */
  editorInicial?: string | null
  /** "Gerar orçamento" de um chamado */
  rascunho?: RascunhoOrcamento | null
}

const corDe = (s: StatusOrcamento) => COR_ORCAMENTO[s]

export function TelaOrcamentos(p: TelaOrcamentosProps) {
  const [selId, setSelId] = useState<string | null>(p.idInicial ?? null)
  const [filtro, setFiltro] = useState<StatusOrcamento | null>(p.statusInicial ?? null)
  const [busca, setBusca] = useState('')
  const [editor, setEditor] = useState<{ aberto: boolean; id: string | null }>(() =>
    p.editorInicial ? { aberto: true, id: p.editorInicial === 'novo' ? null : p.editorInicial } : { aberto: false, id: null })

  const marca = (id: string) => p.marcas.find((m) => m.id === id)
  const linhaAtual = marca(p.contexto.marca_id)

  // status "de verdade" (validade vencida vira expirado)
  const todos = useMemo(() => p.orcamentos.map((o) => ({ o, st: statusEfetivo(o, p.hoje) })), [p.orcamentos, p.hoje])
  const buscados = useMemo(() => {
    const b = semAcento(busca.trim())
    if (!b) return todos
    const dig = b.replace(/\D/g, '')
    return todos.filter(({ o }) => semAcento([o.nome_contato, o.numero, o.bairro, o.problema, ...o.itens.map((i) => i.descricao)].join(' ')).includes(b)
      || (dig.length >= 4 && (o.telefone ?? '').replace(/\D/g, '').includes(dig)))
  }, [todos, busca])
  const visiveis = filtro ? buscados.filter((x) => x.st === filtro) : buscados
  const conta = (s: StatusOrcamento) => buscados.filter((x) => x.st === s).length
  const grupos = agruparPorDia(visiveis, (x) => diaSP(x.o.created_at))

  const sel = p.orcamentos.find((o) => o.id === selId) ?? (p.extra?.id === selId ? p.extra : null)
  const selecionar = useCallback((id: string | null) => { setSelId(id); selecionarNaUrl(id) }, [])
  const fechar = useCallback(() => selecionar(null), [selecionar])
  const mudarFiltro = (s: StatusOrcamento | null) => { setFiltro(s); selecionarNaUrl(s, 's') }

  const emEdicao = editor.id ? (p.orcamentos.find((o) => o.id === editor.id) ?? (p.extra?.id === editor.id ? p.extra : null)) : null

  const linkEscopo = (e: 'linha' | 'praca') => {
    const q = new URLSearchParams()
    q.set('p', p.per)
    if (p.per === 'custom' && p.de && p.ate) { q.set('de', p.de); q.set('ate', p.ate) }
    if (e === 'praca') q.set('escopo', 'praca')
    return `/orcamentos?${q}`
  }
  const totalAberto = buscados.filter((x) => x.st === 'aberto' || x.st === 'enviado').reduce((s, x) => s + x.o.total, 0)
  const perNo = noPeriodo(p.per, p.perLabel)

  const campoBusca = (cls: string) => (
    <label className={`relative ${cls}`}>
      <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
      <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, telefone, nº ou serviço" aria-label="Buscar orçamento"
        className="h-8 w-full rounded-full bg-chip pl-8 pr-3 text-[12.5px] text-fg outline-none transition-shadow placeholder:text-faint focus:bg-surface focus:shadow-[0_0_0_1px_var(--border-strong)]" />
    </label>
  )

  const lista = (
    <FolhaLista
      titulo="Orçamentos"
      sub={<>
        {p.pracaNome} · {p.escopo === 'praca' ? 'todas as marcas' : linhaAtual?.nome_curto}
        {p.podeVerPraca && (
          <Link href={linkEscopo(p.escopo === 'praca' ? 'linha' : 'praca')} className="ml-1.5 rounded-full bg-chip px-2 py-0.5 text-[11.5px] font-medium text-soft transition-colors hover:text-fg">
            {p.escopo === 'praca' ? `só ${linhaAtual?.nome_curto ?? 'a linha'}` : 'ver praça toda'}
          </Link>
        )}
        <span className="text-faint"> · <span className="whitespace-nowrap">{todos.length} {perNo}</span>{totalAberto > 0 && <> · <span className="whitespace-nowrap"><b className="num font-semibold text-soft">{dinheiroCurto(totalAberto)}</b> em aberto</span></>}</span>
      </>}
      direita={<>
        <FiltroPeriodo chave={p.per} de={p.de} ate={p.ate} comTudo />
        {p.podeEditar && (
          <button type="button" className={`${btn.primario} max-sm:w-10 max-sm:px-0`} onClick={() => setEditor({ aberto: true, id: null })} aria-label="Novo orçamento">
            <Plus size={16} strokeWidth={2.4} /><span className="hidden sm:inline">Novo orçamento</span>
          </button>
        )}
      </>}
      filtros={<>
        <button type="button" onClick={() => mudarFiltro(null)} className={chipFiltro(filtro === null)}>Todos <em className="num not-italic opacity-60">{buscados.length}</em></button>
        {STATUS_ORCAMENTO.map((s) => (
          <button key={s.v} type="button" onClick={() => mudarFiltro(filtro === s.v ? null : s.v)} className={chipFiltro(filtro === s.v)}>
            {s.l} <em className="num not-italic opacity-60">{conta(s.v)}</em>
          </button>
        ))}
        {campoBusca('ml-auto hidden w-60 shrink-0 md:block')}
      </>}
    >
      <div className="px-2 pb-1 md:hidden">{campoBusca('block')}</div>
      {!visiveis.length ? (
        <Vazio titulo={busca ? `Nada encontrado para “${busca}”` : filtro ? `Nenhum orçamento ${ROTULO_ORCAMENTO[filtro].toLowerCase()} ${perNo}` : `Nenhum orçamento ${perNo}`}
          acao={!busca && !filtro && p.podeEditar ? <button type="button" className={btn.secundario} onClick={() => setEditor({ aberto: true, id: null })}><Plus size={15} /> Fazer um orçamento</button> : undefined}>
          {busca ? 'Tente outro trecho do nome ou do telefone, ou mude o período para “Tudo”.' : 'Quando o cliente pedir preço antes de agendar, monte o orçamento aqui e mande pelo WhatsApp.'}
        </Vazio>
      ) : grupos.map((g) => (
        <div key={g.dia}>
          <GrupoDia>{rotuloDia(g.dia, p.hoje)} · {g.itens.length}</GrupoDia>
          {g.itens.map(({ o, st }) => (
            <LinhaOrcamento key={o.id} o={o} st={st} hoje={p.hoje} selecionada={o.id === selId} aoClicar={() => selecionar(o.id === selId ? null : o.id)}
              marca={p.escopo === 'praca' ? marca(o.marca_id)?.nome_curto : undefined} />
          ))}
        </div>
      ))}
    </FolhaLista>
  )

  return (
    <>
      <AreaPeek aberto={!!sel} aoFechar={fechar} lista={lista}
        peek={sel && <PainelOrcamento key={sel.id} o={sel} hoje={p.hoje} pracaNome={p.pracaNome} marca={marca(sel.marca_id)} podeEditar={p.podeEditar}
          aoFechar={fechar} aoEditar={() => setEditor({ aberto: true, id: sel.id })} />} />
      <EditorOrcamento key={editor.aberto ? (editor.id ?? 'novo') : 'fechado'} aberto={editor.aberto} inicial={emEdicao} rascunho={editor.id ? null : p.rascunho} hoje={p.hoje}
        contexto={p.contexto} pracaNome={p.pracaNome} uf={p.uf} marcaNome={marca(emEdicao?.marca_id ?? p.contexto.marca_id)?.nome_curto ?? ''}
        servicos={p.servicos} problemas={p.problemas} tecnicos={p.tecnicos ?? []}
        aoFechar={() => setEditor({ aberto: false, id: null })}
        aoSalvar={(o) => { setEditor({ aberto: false, id: null }); selecionar(o.id) }} />
    </>
  )
}

/* ------------------------------------------------------------------ linha */

function validadeTexto(o: Orcamento, st: StatusOrcamento, hoje: string): { t: string; tom?: 'alerta' | 'fraco' } {
  if (st === 'aprovado') return { t: `aprovado ${o.decidido_em ? ddmm(diaSP(o.decidido_em)) : ''}`.trim(), tom: 'fraco' }
  if (st === 'recusado') return { t: `recusado ${o.decidido_em ? ddmm(diaSP(o.decidido_em)) : ''}`.trim(), tom: 'fraco' }
  if (!o.validade) return { t: 'sem validade', tom: 'fraco' }
  if (st === 'expirado') return { t: `venceu ${ddmm(o.validade)}`, tom: 'alerta' }
  if (o.validade === hoje) return { t: 'vence hoje', tom: 'alerta' }
  if (o.validade === somaDias(hoje, 1)) return { t: 'vence amanhã', tom: 'alerta' }
  return { t: `até ${ddmm(o.validade)}` }
}

function resumoItens(o: Orcamento): string {
  if (!o.itens.length) return 'sem itens'
  return o.itens[0].descricao + (o.itens.length > 1 ? ` +${o.itens.length - 1}` : '')
}

function LinhaOrcamento({ o, st, hoje, selecionada, aoClicar, marca }: {
  o: Orcamento; st: StatusOrcamento; hoje: string; selecionada: boolean; aoClicar: () => void; marca?: string
}) {
  const v = validadeTexto(o, st, hoje)
  return (
    <div role="button" tabIndex={0} onClick={aoClicar} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aoClicar() } }}
      aria-pressed={selecionada}
      className={`${linhaLista(selecionada)} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 md:grid-cols-[36px_minmax(0,1.15fr)_minmax(0,1.2fr)_96px_92px_100px]`}>
      <IniciaisStatus nome={o.nome_contato} cor={corDe(st)} className="hidden md:grid" />
      <span className="min-w-0">
        <b className="block truncate text-[14px] font-semibold">{o.nome_contato || 'Sem nome'}</b>
        <span className="block truncate text-[12px] text-soft">
          <span className="num">{numeroCurto(o.numero)}</span>
          {marca && <> · {marca}</>}
          <span className="md:hidden"> · {resumoItens(o)}</span>
          <span className="num hidden md:inline">{o.telefone ? ` · ${formataTelefone(o.telefone)}` : ''}</span>
        </span>
      </span>
      <span className="hidden min-w-0 text-[13px] md:block">
        <span className="block truncate">{resumoItens(o)}</span>
        <span className="block truncate text-[12px] text-soft">{[o.bairro || o.cidade, o.problema].filter(Boolean).join(' · ') || '—'}</span>
      </span>
      <span className="hidden text-right md:block">
        <b className="num block font-display text-[14.5px] font-semibold tracking-[-0.01em]">{dinheiroCurto(o.total)}</b>
      </span>
      <span className={`hidden text-[12.5px] md:block ${v.tom === 'alerta' ? 'font-medium text-warning' : v.tom === 'fraco' ? 'text-faint' : 'text-soft'}`}>{v.t}</span>
      <span className="flex flex-col items-end gap-1 md:block">
        <b className="num font-display text-[14px] font-semibold md:hidden">{dinheiroCurto(o.total)}</b>
        <span className="pill" style={{ '--st': corDe(st) } as CSSProperties}>{ROTULO_ORCAMENTO[st]}</span>
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ texto do WhatsApp */

export function textoOrcamento(o: Orcamento, marca: LinhaMarca | undefined): string {
  const linhas: string[] = []
  linhas.push(`*Orçamento ${numeroCurto(o.numero)}${marca ? ` · ${marca.nome}` : ''}*`)
  linhas.push(`Olá, ${o.nome_contato ?? ''}! Segue o orçamento${o.problema ? ` para ${o.problema.toLowerCase()}` : ''}:`)
  linhas.push('')
  for (const i of o.itens) {
    const total = i.quantidade * i.valor_unitario
    const qtd = i.quantidade === 1 ? '' : ` (${String(i.quantidade).replace('.', ',')}${i.unidade && i.unidade !== 'UN' ? ` ${i.unidade.toLowerCase()}` : ''} × ${formataDinheiro(i.valor_unitario)})`
    linhas.push(`• ${i.descricao}${qtd} — ${formataDinheiro(total)}`)
  }
  linhas.push('')
  if (o.desconto > 0) linhas.push(`Subtotal ${formataDinheiro(o.subtotal)} · desconto − ${formataDinheiro(o.desconto)}`)
  linhas.push(`*Total: ${formataDinheiro(o.total)}*`)
  if (o.condicoes) linhas.push(`Pagamento: ${o.condicoes}`)
  const extras = [o.garantia && `Garantia: ${o.garantia}`, o.validade && `Válido até ${ddmmaaaa(o.validade)}`].filter(Boolean)
  if (extras.length) linhas.push(extras.join(' · '))
  const end = enderecoCurto(o)
  if (end) linhas.push(`Endereço: ${end}`)
  if (o.observacoes) linhas.push(`Obs.: ${o.observacoes}`)
  linhas.push('')
  linhas.push('É só responder aqui para agendar.')
  return linhas.join('\n')
}

/* ------------------------------------------------------------------ painel */

const ETAPA: Record<StatusOrcamento, number> = { aberto: 0, enviado: 1, aprovado: 2, recusado: 2, expirado: 2 }

function PainelOrcamento({ o, hoje, pracaNome, marca, podeEditar, aoFechar, aoEditar }: {
  o: Orcamento; hoje: string; pracaNome: string; marca: LinhaMarca | undefined; podeEditar: boolean; aoFechar: () => void; aoEditar: () => void
}) {
  const router = useRouter()
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [recusando, setRecusando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [copiado, setCopiado] = useState(false)

  const st = statusEfetivo(o, hoje)
  const texto = textoOrcamento(o, marca)
  const link = linkWhatsapp(o.telefone, texto)
  const pdf = `/orcamentos/${o.id}/imprimir`
  const editavel = podeEditar && (st === 'aberto' || st === 'enviado' || st === 'expirado')
  const final = st === 'aprovado' ? 'Aprovado' : st === 'recusado' ? 'Recusado' : st === 'expirado' ? 'Expirado' : 'Aprovado'

  const roda = (fn: () => Promise<{ ok: true } | { ok: false; erro: string }>, ok: string) => start(async () => {
    const r = await fn()
    if (!r.ok) toast(r.erro, { tipo: 'erro' })
    else { toast(ok); router.refresh() }
  })

  const enviar = () => {
    if (st === 'aberto' && podeEditar) roda(() => marcarOrcamentoEnviado(o.id), 'Marcado como enviado')
  }
  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 1600) } catch { toast('Não deu para copiar.', { tipo: 'erro' }) }
  }
  const aprovar = () => start(async () => {
    const r = await aprovarOrcamento(o.id)
    if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
    toast('Aprovado. O chamado está pronto para agendar.', { acao: { label: 'Abrir chamado', fazer: () => router.push(`/chamados?id=${r.data}`) } })
    router.refresh()
  })
  const recusar = () => roda(async () => { const r = await recusarOrcamento(o.id, motivo); if (r.ok) setRecusando(false); return r }, 'Orçamento recusado')
  const novaValidade = somaDias(hoje, 7)

  const proximoTitulo = st === 'aberto' ? 'Próximo passo · mandar para o cliente'
    : st === 'enviado' ? `Aguardando resposta${o.enviado_em ? ` · enviado ${dataHoraSP(o.enviado_em)}` : ''}`
    : st === 'aprovado' ? `Aprovado${o.decidido_em ? ` em ${ddmm(diaSP(o.decidido_em))}` : ''}${o.chamado_numero ? ` · virou o ${numeroCurto(o.chamado_numero)}` : ''}`
    : st === 'recusado' ? `Recusado${o.decidido_em ? ` em ${ddmm(diaSP(o.decidido_em))}` : ''}`
    : `Venceu em ${ddmm(o.validade)}`

  const historico = [
    o.decidido_em && (o.status === 'aprovado' || o.status === 'recusado') && {
      id: 'd', cor: corDe(o.status), texto: <>{o.status === 'aprovado' ? 'Aprovado pelo cliente' : 'Recusado'}{o.motivo_recusa ? ` — ${o.motivo_recusa}` : ''} · <span className="num">{dataHoraSP(o.decidido_em)}</span></>,
    },
    o.enviado_em && { id: 'e', cor: corDe('enviado'), texto: <>Enviado no WhatsApp · <span className="num">{dataHoraSP(o.enviado_em)}</span></> },
    o.updated_at !== o.created_at && diaSP(o.updated_at) !== diaSP(o.created_at) && !o.decidido_em && { id: 'u', cor: 'var(--foreground-faint)', texto: <>Editado · <span className="num">{dataHoraSP(o.updated_at)}</span></> },
    { id: 'c', cor: corDe('aberto'), texto: <>Criado{o.criador_nome ? <> por {o.criador_nome}</> : null} · <span className="num">{dataHoraSP(o.created_at)}</span></> },
  ].filter(Boolean) as { id: string; cor: string; texto: ReactNode }[]

  return (
    <>
      <PeekCabecalho titulo={o.nome_contato || 'Sem nome'} aoFechar={aoFechar}
        sub={<span className="num">{numeroCurto(o.numero)} · {marca?.nome_curto ?? pracaNome}{o.criador_nome ? ` · por ${o.criador_nome}` : ''}, {dataHoraSP(o.created_at)}</span>}
        acoes={editavel ? <button type="button" onClick={aoEditar} className="grid size-8 shrink-0 place-items-center rounded-full bg-chip text-soft transition-colors hover:text-fg" aria-label="Editar orçamento" title="Editar"><Pencil size={14} /></button> : undefined} />
      <PeekCorpo>
        <Etapas etapas={['Aberto', 'Enviado', final]} atual={ETAPA[st]} cor={corDe(st)} />

        <Proximo titulo={proximoTitulo}>
          <AnimatePresence mode="wait" initial={false}>
            {recusando ? (
              <motion.div key="recusa" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }} className="mt-2.5">
                <textarea autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (opcional): achou caro, resolveu sozinho, fechou com outro…"
                  className={`${textareaCls} bg-surface`} />
                <div className="mt-2.5 flex gap-2">
                  <button type="button" className={`${btn.perigo} flex-1`} disabled={pendente} onClick={recusar}><X size={15} /> Confirmar recusa</button>
                  <button type="button" className={btn.fantasma} onClick={() => setRecusando(false)}>Voltar</button>
                </div>
              </motion.div>
            ) : (
              <motion.div key="acoes" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
                {st === 'aprovado' ? (
                  <p className="mt-2 text-[13px] text-soft">O cliente topou. Agende a visita no chamado{o.chamado_numero ? <> <b className="num text-fg">{numeroCurto(o.chamado_numero)}</b></> : null} — o valor já foi junto.</p>
                ) : st === 'recusado' ? (
                  <p className="mt-2 text-[13px] text-soft">{o.motivo_recusa ? <>Motivo: <span className="text-fg">{o.motivo_recusa}</span></> : 'Sem motivo informado.'}</p>
                ) : st === 'expirado' ? (
                  <p className="mt-2 text-[13px] text-soft">Passou da validade. Renove para mandar de novo com o mesmo preço.</p>
                ) : null}

                <div className="mt-3 flex gap-2">
                  {st === 'aberto' && (<>
                    <Link href={pdf} className={`${tinta} flex-1`} data-testid="gerar-pdf"><FileText size={15} /> Gerar PDF</Link>
                    {podeEditar && <button type="button" className={`${btn.secundario} flex-1`} disabled={pendente} onClick={aprovar}><Check size={15} /> Aprovar</button>}
                  </>)}
                  {st === 'enviado' && (<>
                    {podeEditar && <button type="button" className={`${tinta} flex-1`} disabled={pendente} onClick={aprovar}><Check size={15} /> Cliente aprovou</button>}
                    <Link href={pdf} className={`${btn.secundario} flex-1`}><FileText size={15} /> PDF</Link>
                  </>)}
                  {st === 'aprovado' && o.chamado_id && (
                    <Link href={`/chamados?id=${o.chamado_id}`} className={`${tinta} flex-1`}>Abrir chamado <ArrowUpRight size={15} /></Link>
                  )}
                  {(st === 'aprovado' || st === 'recusado') && (
                    <Link href={pdf} className={`${btn.secundario} ${st === 'aprovado' && o.chamado_id ? '' : 'flex-1'}`}><FileText size={15} /> PDF</Link>
                  )}
                  {st === 'expirado' && podeEditar && (<>
                    <button type="button" className={`${tinta} flex-1`} disabled={pendente}
                      onClick={() => roda(() => renovarValidadeOrcamento(o.id, novaValidade), `Válido até ${ddmm(novaValidade)}`)}>
                      <RotateCcw size={15} /> Renovar até {ddmm(novaValidade)}
                    </button>
                    <button type="button" className={`${btn.secundario} flex-1`} disabled={pendente} onClick={aprovar}><Check size={15} /> Aprovar</button>
                  </>)}
                  {st === 'recusado' && podeEditar && (
                    <button type="button" className={`${btn.secundario} flex-1`} disabled={pendente}
                      onClick={() => roda(() => reabrirOrcamento(o.id, o.validade && o.validade < hoje ? novaValidade : null), 'Orçamento reaberto')}>
                      <RotateCcw size={15} /> Reabrir orçamento
                    </button>
                  )}
                </div>
                {st === 'aprovado' && podeEditar && (
                  <div className="mt-1.5 flex justify-center">
                    <button type="button" className={`${btn.fantasma} ${btn.pequeno}`} disabled={pendente} data-testid="desfazer-aprovacao"
                      onClick={() => roda(() => desfazerAprovacao(o.id), o.enviado_em ? 'Voltou para aguardando resposta' : 'Voltou para aberto')}>
                      <Undo2 size={13} /> Aprovou sem querer? Desfazer
                    </button>
                  </div>
                )}
                {(st === 'aberto' || st === 'enviado' || st === 'expirado') && (
                  <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1">
                    {st === 'expirado' && <Link href={pdf} className={`${btn.fantasma} ${btn.pequeno}`}><FileText size={13} /> Ver PDF</Link>}
                    {st === 'aberto' && podeEditar && (
                      <button type="button" className={`${btn.fantasma} ${btn.pequeno}`} disabled={pendente} data-testid="marcar-enviado"
                        onClick={() => roda(() => marcarOrcamentoEnviado(o.id), 'Aguardando resposta do cliente')}>
                        <Clock size={13} /> Já mandei · aguardando resposta
                      </button>
                    )}
                    <a href={link} target="_blank" rel="noopener noreferrer" onClick={enviar} className={`${btn.fantasma} ${btn.pequeno}`}><Send size={13} /> Mandar em texto</a>
                    <button type="button" className={`${btn.fantasma} ${btn.pequeno}`} onClick={copiar}>
                      {copiado ? <Check size={13} /> : <Copy size={13} />} {copiado ? 'Copiado' : 'Copiar texto'}
                    </button>
                    {podeEditar && <button type="button" className={`${btn.fantasma} ${btn.pequeno} hover:text-negative`} onClick={() => setRecusando(true)}><X size={13} /> Cliente recusou</button>}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </Proximo>

        <div className="mt-4">
          <PeekSecao titulo={`Itens · ${o.itens.length}`}>
            <ul className="px-[22px]">
              {o.itens.map((i, k) => (
                <li key={k} className="flex items-baseline gap-3 py-1.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] leading-snug">{i.descricao}</span>
                    {i.quantidade !== 1 && <span className="num block text-[12px] text-faint">{String(i.quantidade).replace('.', ',')}{i.unidade && i.unidade !== 'UN' ? ` ${i.unidade.toLowerCase()}` : ''} × {formataDinheiro(i.valor_unitario)}</span>}
                  </span>
                  <span className="num shrink-0 text-[13.5px] font-medium">{formataDinheiro(i.quantidade * i.valor_unitario)}</span>
                </li>
              ))}
            </ul>
            <div className="mx-[22px] mt-2 border-t border-dashed border-line-strong pt-2.5 text-[13px]">
              {o.desconto > 0 && (<>
                <p className="flex justify-between text-soft"><span>Subtotal</span><span className="num">{formataDinheiro(o.subtotal)}</span></p>
                <p className="flex justify-between text-soft"><span>Desconto</span><span className="num">− {formataDinheiro(o.desconto)}</span></p>
              </>)}
              <p className="mt-1 flex items-baseline justify-between">
                <span className="font-medium">Total</span>
                <b className="num font-display text-[22px] font-bold tracking-[-0.03em]">{formataDinheiro(o.total)}</b>
              </p>
            </div>
          </PeekSecao>
        </div>

        <InfoGrade>
          <Info rotulo="Telefone"><span className="num">{formataTelefone(o.telefone) || '—'}</span></Info>
          <Info rotulo="O que entupiu">{o.problema || '—'}</Info>
          <Info rotulo="Endereço" largo>{enderecoCurto(o) || '—'}</Info>
          {o.condicoes && <Info rotulo="Pagamento">{o.condicoes}</Info>}
          {o.garantia && <Info rotulo="Garantia">{o.garantia}</Info>}
          <Info rotulo="Validade"><span className="num">{o.validade ? ddmmaaaa(o.validade) : '—'}</span></Info>
          {o.observacoes && <Info rotulo="Observações" largo><span className="font-normal">{o.observacoes}</span></Info>}
        </InfoGrade>

        <LinhaTempo itens={historico} />
      </PeekCorpo>
    </>
  )
}
