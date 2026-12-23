'use client'

import { Children, isValidElement, useCallback, useMemo, useState, useTransition, type CSSProperties } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowUpRight, Banknote, Check, ChevronDown, Copy, CreditCard, FileText, Link2, Pencil, Printer, QrCode, Search, Send, Wallet, X } from 'lucide-react'
import { AreaPeek, Bolha, FolhaLista, GrupoDia, Info, InfoGrade, PeekCabecalho, PeekCorpo, PeekSecao, Proximo,
  linhaLista, selecionarNaUrl } from '@/components/peek'
import { Segmentado, Vazio, btn, chipFiltro, inputCls, segItem } from '@/components/ui'
import { FiltroPeriodo } from '@/components/FiltroPeriodo'
import { useToast } from '@/components/Toast'
import { formataDinheiro, parseDinheiro } from '@/lib/domain/dinheiro'
import { formataTelefone, linkWhatsappCliente, linkWhatsappCompartilhar } from '@/lib/domain/telefone'
import { linkAssinatura, textoWhatsappAssinatura } from '@/lib/domain/os-link'
import type { ZonaCurta } from '@/lib/domain/zonas'
import { COR_PAGAMENTO, METODOS, ROTULO_METODO, ROTULO_PAGAMENTO, STATUS_PAGAMENTO, type OsLista, type OsRecebidaFora } from '@/lib/db/ordens'
import { registrarPagamentoOs } from '@/app/actions/ordens'
import type { MetodoPagamento, StatusPagamento } from '@/lib/types'
import {
  agruparPorDia, noPeriodo, ddmm, ddmmaaaa, dinheiroCurto, enderecoCurto, linkWhatsapp, numeroCurto, rotuloDia, semAcento, type Per,
} from '../orcamentos/comum'

/** Tinta no claro; no escuro vira pílula clara (a tinta grafite some sobre a folha). */
const tinta = `${btn.tinta} dark:bg-fg dark:text-bg`

export interface TelaOsProps {
  ordens: OsLista[]
  /** OS pedida no ?id= que não está no período/filtro (abre o painel mesmo assim) */
  extra?: OsLista | null
  /** OS de outro mês com parcela paga neste período (e quanto entrou nele) */
  recebidasFora?: OsRecebidaFora[]
  per: Per
  de?: string
  ate?: string
  perLabel: string
  hoje: string
  /** rede: master/financeiro escolhem praça e marca; atendente fica na linha atual */
  rede: boolean
  pracaId: string | null
  marcaId: string | null
  pracas: { id: string; nome: string }[]
  marcas: { id: string; nome: string; nome_curto: string }[]
  podePagar: boolean
  /** pode abrir o editor da OS (no chamado) */
  podeEditar?: boolean
  idInicial?: string | null
  statusInicial?: StatusPagamento | null
  /** técnico escolhido (?tec=) */
  tecInicial?: string | null
  /** zonas da praça escolhida (Rio) — vazio nas outras */
  zonas?: ZonaCurta[]
}

/** o que a empresa recebe: no terceirizado, sem a parte do terceiro e o aluguel de máquina */
const daEmpresa = (o: Pick<OsLista, 'total' | 'valor_empresa'>) => o.valor_empresa ?? o.total
const falta = (o: Pick<OsLista, 'total' | 'valor_empresa' | 'valor_pago'>) => Math.max(Math.round((daEmpresa(o) - o.valor_pago) * 100) / 100, 0)

export function TelaOs(p: TelaOsProps) {
  const [selId, setSelId] = useState<string | null>(p.idInicial ?? null)
  const [filtro, setFiltro] = useState<StatusPagamento | null>(p.statusInicial ?? null)
  const [busca, setBusca] = useState('')
  const [zona, setZona] = useState<string | null>(null)
  const zonas = p.zonas ?? []
  // técnicos que fizeram OS no período/base (sozinhos ou dividindo o serviço)
  const tecnicos = useMemo(() => {
    const m = new Map<string, { id: string; nome: string; qtd: number; praca: string }>()
    for (const o of p.ordens) {
      for (const [id, nome] of [[o.tecnico_id, o.tecnico_nome], [o.tecnico2_id, o.tecnico2_nome]] as const) {
        if (!id) continue
        const t = m.get(id) ?? { id, nome: nome ?? 'Técnico', qtd: 0, praca: o.chamado.praca_id }
        t.qtd += 1
        m.set(id, t)
      }
    }
    const l = [...m.values()]
    // mesmo nome em bases diferentes (ex.: dois Leonardos): mostra a base junto
    return l.map((t) => ({ ...t, rotulo: l.some((x) => x.id !== t.id && x.nome === t.nome) ? `${t.nome} · ${p.pracas.find((x) => x.id === t.praca)?.nome ?? ''}` : t.nome }))
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo))
  }, [p.ordens, p.pracas])
  // no seletor: separados por base quando a lista é da rede toda
  const tecnicosPorBase = useMemo(() => {
    const g = new Map<string, typeof tecnicos>()
    for (const t of tecnicos) g.set(t.praca, [...(g.get(t.praca) ?? []), t])
    return [...g.entries()].map(([praca, itens]) => ({ praca, nome: p.pracas.find((x) => x.id === praca)?.nome ?? 'Outra base', itens: itens.sort((a, b) => a.nome.localeCompare(b.nome)) }))
      .sort((a, b) => a.nome.localeCompare(b.nome))
  }, [tecnicos, p.pracas])
  const router = useRouter()
  const [tec, setTec] = useState<string | null>(p.tecInicial ?? null)
  const mudarTec = (id: string | null) => { setTec(id); selecionarNaUrl(id, 'tec') }

  const praca = (id: string | null) => p.pracas.find((x) => x.id === id)
  const marca = (id: string | null) => p.marcas.find((x) => x.id === id)

  const filtrar = useCallback((lista: OsLista[]) => {
    const b = semAcento(busca.trim())
    const doTec = tec ? lista.filter((o) => o.tecnico_id === tec || o.tecnico2_id === tec) : lista
    const daZona = zona ? doTec.filter((o) => o.chamado.regiao_id === zona) : doTec
    if (!b) return daZona
    const dig = b.replace(/\D/g, '')
    return daZona.filter((o) => semAcento([o.numero, o.chamado.numero, o.chamado.nome_contato, o.chamado.bairro, o.tecnico_nome, o.tecnico2_nome, ...o.itens.map((i) => i.descricao)].join(' ')).includes(b)
      || (dig.length >= 4 && (o.chamado.telefone ?? '').replace(/\D/g, '').includes(dig)))
  }, [busca, zona, tec])
  const buscadas = useMemo(() => filtrar(p.ordens), [p.ordens, filtrar])
  // OS de outros meses com parcela paga neste período (ex.: boleto de outubro pago agora)
  const fora = useMemo(() => {
    const r = p.recebidasFora ?? []
    const ok = new Set(filtrar(r.map((x) => x.os)).map((o) => o.id))
    return r.filter((x) => ok.has(x.os.id))
  }, [p.recebidasFora, filtrar])
  const recebidoFora = Math.round(fora.reduce((s, x) => s + x.recebido, 0) * 100) / 100
  // clicou em "A receber": só as OS que ainda têm valor a receber
  const [soAReceber, setSoAReceber] = useState(false)
  const visiveis = soAReceber ? buscadas.filter((o) => falta(o) > 0) : filtro ? buscadas.filter((o) => o.status_pagamento === filtro) : buscadas
  const conta = (s: StatusPagamento) => buscadas.filter((o) => o.status_pagamento === s).length
  const faturado = buscadas.reduce((s, o) => s + daEmpresa(o), 0)
  const aReceber = buscadas.reduce((s, o) => s + falta(o), 0)
  // o que já entrou na conta = faturado − a receber
  const recebidoDasOs = Math.max(Math.round((faturado - aReceber) * 100) / 100, 0)
  // + parcelas de OS de outros meses pagas neste período
  const recebido = Math.round((recebidoDasOs + recebidoFora) * 100) / 100
  const foraVisiveis = soAReceber ? [] : filtro ? fora.filter((x) => x.os.status_pagamento === filtro) : fora
  const osAReceber = buscadas.filter((o) => falta(o) > 0).length
  // vencimentos das partes "a receber" (boleto/PIX/cartão com data)
  const vencimentos = buscadas.flatMap((o) => falta(o) > 0 ? o.pagamentos.filter((x) => x.pendente && x.vencimento).map((x) => x.vencimento!) : [])
  const vencidas = vencimentos.filter((v) => v < p.hoje).length
  const proximoVenc = vencimentos.filter((v) => v >= p.hoje).sort()[0]
  const grupos = agruparPorDia(visiveis, (o) => o.data_execucao)
  const perNo = noPeriodo(p.per, p.perLabel)

  const sel = p.ordens.find((o) => o.id === selId) ?? fora.find((x) => x.os.id === selId)?.os ?? (p.extra?.id === selId ? p.extra : null)
  const selecionar = useCallback((id: string | null) => { setSelId(id); selecionarNaUrl(id) }, [])
  const fechar = useCallback(() => selecionar(null), [selecionar])
  const mudarFiltro = (s: StatusPagamento | null) => { setSoAReceber(false); setFiltro(s); selecionarNaUrl(s, 's') }
  const alternarAReceber = () => { setSoAReceber((v) => !v); setFiltro(null); selecionarNaUrl(null, 's') }

  const link = (m: { praca?: string | null; marca?: string | null }) => {
    const q = new URLSearchParams()
    q.set('p', p.per)
    if (p.per === 'custom' && p.de && p.ate) { q.set('de', p.de); q.set('ate', p.ate) }
    if (p.rede) {
      const pr = 'praca' in m ? m.praca : p.pracaId
      q.set('praca', pr ?? 'rede')
      const mc = 'marca' in m ? m.marca : p.marcaId
      if (mc) q.set('marca', mc)
    }
    return `/os?${q}`
  }
  // relatório para imprimir / PDF: mesmos filtros (período, base, marca, técnico, situação)
  const linkRelatorio = (() => {
    const q = new URLSearchParams(link({}).split('?')[1])
    if (tec) q.set('tec', tec)
    if (filtro && !soAReceber) q.set('s', filtro)
    return `/os/relatorio?${q}`
  })()
  const nomeTec = tecnicos.find((t) => t.id === tec)?.nome

  const onde = p.rede
    ? `${p.pracaId ? praca(p.pracaId)?.nome : 'Rede toda'} · ${p.marcaId ? marca(p.marcaId)?.nome_curto : 'todas as marcas'}`
    : `${praca(p.pracaId)?.nome ?? ''} · ${marca(p.marcaId)?.nome_curto ?? ''}`

  const campoBusca = (cls: string) => (
    <label className={`relative ${cls}`}>
      <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
      <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Cliente, OS, técnico ou serviço" aria-label="Buscar OS"
        className="h-8 w-full rounded-full bg-chip pl-8 pr-3 text-[12.5px] text-fg outline-none transition-shadow placeholder:text-faint focus:bg-surface focus:shadow-[0_0_0_1px_var(--border-strong)]" />
    </label>
  )

  const lista = (
    <FolhaLista
      titulo="Ordens de serviço"
      sub={<>
        {onde}
        <span className="text-faint"> · {buscadas.length} OS {perNo}</span>
      </>}
      direita={
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <FiltroPeriodo chave={p.per} de={p.de} ate={p.ate} comTudo />
          <Link href={linkRelatorio} className={chipFiltro(false)} data-testid="os-relatorio"
            title={`Relatório de OS${nomeTec ? ` de ${nomeTec}` : ''} para imprimir ou salvar em PDF`}>
            <Printer size={13} strokeWidth={2.25} />Imprimir / PDF
          </Link>
        </div>
      }
      filtros={
        <div className="flex min-w-full flex-col gap-2" data-testid="os-filtros">
          {/* 1ª linha: situação do pagamento + busca */}
          <div className="flex items-center gap-2">
            <Segmentado className="shrink-0">
              <button type="button" onClick={() => mudarFiltro(null)} className={segItem(filtro === null && !soAReceber)}>Todas <em className="num ml-1 not-italic opacity-60">{buscadas.length}</em></button>
              {STATUS_PAGAMENTO.map((s) => (
                <button key={s.v} type="button" onClick={() => mudarFiltro(filtro === s.v ? null : s.v)} className={segItem(filtro === s.v)}>
                  {s.l} <em className="num ml-1 not-italic opacity-60">{conta(s.v)}</em>
                </button>
              ))}
            </Segmentado>
            {campoBusca('ml-auto hidden w-60 shrink-0 md:block')}
          </div>
          {/* 2ª linha: um seletor para cada filtro (base, marca, técnico, zona) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {p.rede && (
              <Seletor rotulo="Base" testid="filtro-base" valor={p.pracaId ?? ''} ativo={!!p.pracaId}
                aoMudar={(v) => { mudarTec(null); setZona(null); router.push(link({ praca: v || null })) }}>
                <option value="">Rede toda</option>
                {p.pracas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </Seletor>
            )}
            {p.rede && p.marcas.length > 1 && (
              <Seletor rotulo="Marca" testid="filtro-marca" valor={p.marcaId ?? ''} ativo={!!p.marcaId}
                aoMudar={(v) => router.push(link({ marca: v || null }))}>
                <option value="">Todas</option>
                {p.marcas.map((x) => <option key={x.id} value={x.id}>{x.nome_curto}</option>)}
              </Seletor>
            )}
            {(tecnicos.length > 0 || tec) && (
              <Seletor rotulo="Técnico" testid="filtro-tecnico" valor={tec ?? ''} ativo={!!tec} aoMudar={(v) => mudarTec(v || null)}>
                <option value="">Todos ({tecnicos.length})</option>
                {tecnicosPorBase.length > 1
                  ? tecnicosPorBase.map((g) => (
                    <optgroup key={g.praca} label={g.nome}>
                      {g.itens.map((t) => <option key={t.id} value={t.id}>{t.nome} · {t.qtd} OS</option>)}
                    </optgroup>
                  ))
                  : tecnicos.map((t) => <option key={t.id} value={t.id}>{t.rotulo} · {t.qtd} OS</option>)}
              </Seletor>
            )}
            {zonas.length > 0 && (
              <Seletor rotulo="Zona" testid="filtro-zona" valor={zona ?? ''} ativo={!!zona} aoMudar={(v) => setZona(v || null)}>
                <option value="">Todas</option>
                {zonas.map((z) => <option key={z.id} value={z.id}>{z.nome} · {p.ordens.filter((o) => o.chamado.regiao_id === z.id).length}</option>)}
              </Seletor>
            )}
            {(tec || zona || filtro || soAReceber || busca || (p.rede && (p.pracaId || p.marcaId))) && (
              <button type="button" className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium text-soft hover:text-fg"
                onClick={() => {
                  mudarTec(null); setZona(null); setBusca(''); mudarFiltro(null)
                  if (p.rede && (p.pracaId || p.marcaId)) router.push(link({ praca: null, marca: null }))
                }}>
                <X size={13} strokeWidth={2.4} /> Limpar filtros
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="px-2 pb-1 md:hidden">{campoBusca('block')}</div>
      {/* dinheiro do período, com os filtros acima (base, marca, zona, busca) */}
      <div className="grid grid-cols-1 gap-2 px-2 pb-3 pt-1 sm:grid-cols-3" data-testid="os-resumo-dinheiro">
        <CaixaValor rotulo="Já recebido (na conta)" valor={recebido} cor="var(--positive)"
          detalhe={recebidoFora > 0
            ? `+ ${dinheiroCurto(recebidoFora)} de parcela${fora.length > 1 ? 's' : ''} de OS de outro mês`
            : faturado > 0 ? `${Math.round((100 * recebido) / faturado)}% do faturado` : 'nada faturado'} />
        <CaixaValor rotulo="A receber" valor={aReceber} cor="var(--warning)" ativo={soAReceber} aoClicar={aReceber > 0 || soAReceber ? alternarAReceber : undefined}
          dica={soAReceber ? 'mostrando só as OS a receber · toque para ver todas' : 'toque para ver as OS a receber'}
          detalhe={aReceber > 0
            ? [`${osAReceber} OS`, vencidas ? `${vencidas} vencida${vencidas > 1 ? 's' : ''}` : null, proximoVenc ? `próximo vence ${ddmm(proximoVenc)}` : null].filter(Boolean).join(' · ')
            : 'tudo recebido'} />
        <CaixaValor rotulo="Total faturado" valor={faturado} cor="var(--foreground)" detalhe={recebidoFora > 0 ? 'OS feitas no período' : 'recebido + a receber'} />
      </div>
      {!visiveis.length && !foraVisiveis.length ? (
        <Vazio titulo={busca ? `Nada encontrado para “${busca}”` : soAReceber ? `Nenhuma OS a receber ${perNo}` : filtro ? `Nenhuma OS ${ROTULO_PAGAMENTO[filtro].toLowerCase()} ${perNo}` : `Nenhuma OS ${perNo}`}>
          {busca ? 'Tente outro trecho do nome, o número da OS ou mude o período para “Tudo”.' : 'A OS nasce no chamado, quando o serviço é marcado como executado.'}
        </Vazio>
      ) : grupos.map((g) => (
        <div key={g.dia}>
          <GrupoDia>
            {rotuloDia(g.dia, p.hoje)} · {g.itens.length}
            <span className="num ml-1.5 font-sans normal-case tracking-normal">{dinheiroCurto(g.itens.reduce((s, o) => s + daEmpresa(o), 0))}</span>
          </GrupoDia>
          {g.itens.map((o) => (
            <LinhaOs key={o.id} o={o} zona={zonas.find((z) => z.id === o.chamado.regiao_id)} selecionada={o.id === selId} aoClicar={() => selecionar(o.id === selId ? null : o.id)}
              onde={p.rede && (!p.pracaId || !p.marcaId) ? [!p.pracaId && praca(o.chamado.praca_id)?.nome, !p.marcaId && marca(o.chamado.marca_id)?.nome_curto].filter(Boolean).join(' · ') : undefined} />
          ))}
        </div>
      ))}
      {foraVisiveis.length > 0 && (
        <div data-testid="os-pagas-fora">
          <GrupoDia>
            Parcelas pagas {perNo} · OS de outros meses · {foraVisiveis.length}
            <span className="num ml-1.5 font-sans normal-case tracking-normal">{dinheiroCurto(foraVisiveis.reduce((s, x) => s + x.recebido, 0))}</span>
          </GrupoDia>
          {foraVisiveis.map(({ os: o, recebido: r }) => (
            <LinhaOs key={o.id} o={o} zona={zonas.find((z) => z.id === o.chamado.regiao_id)} selecionada={o.id === selId} aoClicar={() => selecionar(o.id === selId ? null : o.id)}
              onde={[`serviço de ${ddmmaaaa(o.data_execucao)}`, `entrou ${formataDinheiro(r)}`, p.rede && !p.pracaId && praca(o.chamado.praca_id)?.nome].filter(Boolean).join(' · ')} />
          ))}
        </div>
      )}
    </FolhaLista>
  )

  return (
    <AreaPeek aberto={!!sel} aoFechar={fechar} lista={lista}
      peek={sel && <PainelOs key={sel.id} o={sel} hoje={p.hoje} podePagar={p.podePagar} podeEditar={!!p.podeEditar} aoFechar={fechar}
        pracaNome={p.rede ? praca(sel.chamado.praca_id)?.nome : undefined} marca={marca(sel.chamado.marca_id)} />} />
  )
}

/* ------------------------------------------------------------------ linha */

const FUSO = 'America/Sao_Paulo'

/** Quando a OS foi lançada (executado/faturado): "faturada às 14:32"; se lançada noutro dia, com a data. */
function horaFaturada(o: OsLista): string {
  const quando = new Date(o.created_at)
  if (Number.isNaN(quando.getTime())) return numeroCurto(o.numero)
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hour12: false }).format(quando)
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(quando)
  return dia === o.data_execucao ? `faturada às ${hora}` : `lançada ${ddmm(dia)} às ${hora}`
}

/** Número da OS no lugar das iniciais, tingido pela cor do pagamento. */
function NumeroOs({ numero, cor }: { numero: string; cor: string }) {
  const n = numeroCurto(numero).replace(/^OS-/i, '')
  return (
    <span className={`num grid h-9 w-full shrink-0 place-items-center rounded-xl font-bold tracking-[-0.01em] ${n.length > 5 ? 'text-[11px]' : 'text-[12.5px]'}`}
      style={{ color: cor, background: `color-mix(in srgb, ${cor} 12%, transparent)` } as CSSProperties}
      title={`OS ${n}`}>
      {n}
    </span>
  )
}

function resumoItens(o: OsLista): string {
  if (!o.itens.length) return o.chamado.problema ?? 'Serviço'
  return o.itens[0].descricao + (o.itens.length > 1 ? ` +${o.itens.length - 1}` : '')
}

function LinhaOs({ o, selecionada, aoClicar, onde, zona }: { o: OsLista; selecionada: boolean; aoClicar: () => void; onde?: string; zona?: ZonaCurta | null }) {
  const cor = COR_PAGAMENTO[o.status_pagamento]
  const resta = falta(o)
  return (
    <div role="button" tabIndex={0} onClick={aoClicar} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aoClicar() } }}
      aria-pressed={selecionada}
      className={`${linhaLista(selecionada)} grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-3 md:gap-x-3.5 md:grid-cols-[58px_minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,0.6fr)_96px_92px]`}>
      <NumeroOs numero={o.numero} cor={cor} />
      <span className="min-w-0">
        <b className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold">
          <span className="truncate">{o.chamado.nome_contato || 'Sem nome'}</span>
          {zona && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-chip px-1.5 py-px text-[10.5px] font-semibold text-soft">
              <span className="size-1.5 rounded-full" style={{ background: zona.cor }} />{zona.nome}
            </span>
          )}
        </b>
        <span className="block truncate text-[12px] text-soft">
          <span className="num">{horaFaturada(o)}</span>
          {onde && <> · {onde}</>}
          <span className="md:hidden">{o.tecnico_nome || o.equipe ? ` · ${tecnicosDaOs(o) ?? o.equipe}` : ''}</span>
          <span className="num hidden md:inline">{!onde && o.chamado.telefone ? ` · ${formataTelefone(o.chamado.telefone)}` : ''}</span>
        </span>
      </span>
      <span className="hidden min-w-0 text-[13px] md:block">
        <span className="block truncate">{resumoItens(o)}</span>
        <span className="block truncate text-[12px] text-soft">{[o.chamado.bairro || o.chamado.cidade, o.chamado.problema].filter(Boolean).join(' · ') || '—'}</span>
      </span>
      <span className="hidden min-w-0 text-[12.5px] md:block">
        <span className="block truncate font-medium">{tecnicosDaOs(o) ?? (o.equipe?.trim()
          ? <span title="Escrito só na equipe: escolha o técnico responsável na OS">{o.equipe}<span className="ml-1 font-normal text-faint">(equipe)</span></span>
          : <span className="font-normal text-faint">sem técnico</span>)}</span>
        {o.comissao_valor + (o.comissao2_valor ?? 0) > 0 && <span className="num block truncate text-[11.5px] text-faint">comissão {dinheiroCurto(o.comissao_valor + (o.comissao2_valor ?? 0))}</span>}
      </span>
      <span className="hidden text-right md:block">
        <b className="num block font-display text-[14.5px] font-semibold tracking-[-0.01em]">{dinheiroCurto(o.total)}</b>
        {o.status_pagamento === 'parcial' && <span className="num block text-[11.5px] text-warning">falta {dinheiroCurto(resta)}</span>}
      </span>
      <span className="flex flex-col items-end gap-1 md:block md:justify-self-end">
        <b className="num font-display text-[14px] font-semibold md:hidden">{dinheiroCurto(o.total)}</b>
        <span className="pill" style={{ '--st': cor } as CSSProperties}>{ROTULO_PAGAMENTO[o.status_pagamento]}</span>
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ texto */

export function textoResumoOs(o: OsLista, marcaNome: string | undefined): string {
  const pago = o.status_pagamento === 'pago'
  const l: string[] = []
  l.push(`*${pago ? 'Recibo' : 'Resumo do serviço'} · ${numeroCurto(o.numero)}${marcaNome ? ` · ${marcaNome}` : ''}*`)
  l.push(`${o.chamado.nome_contato ?? 'Cliente'} · feito em ${ddmmaaaa(o.data_execucao)}${o.tecnico_nome ? ` por ${tecnicosDaOs(o)}` : ''}`)
  l.push('')
  for (const i of o.itens) {
    const qtd = i.quantidade === 1 ? '' : ` (${String(i.quantidade).replace('.', ',')}${i.unidade !== 'UN' ? ` ${i.unidade.toLowerCase()}` : ''} × ${formataDinheiro(i.valor_unitario)})`
    l.push(`• ${i.descricao}${qtd} — ${formataDinheiro(i.total)}`)
  }
  if (o.desconto > 0) l.push(`Desconto: − ${formataDinheiro(o.desconto)}`)
  l.push(`*Total: ${formataDinheiro(o.total)}*`)
  l.push('')
  for (const pg of o.pagamentos) {
    l.push(pg.pendente
      ? `A receber ${ROTULO_METODO[pg.metodo] ?? pg.metodo}${pg.vencimento ? ` (vence ${ddmm(pg.vencimento)})` : ''}: ${formataDinheiro(pg.valor)}`
      : `Pago ${ROTULO_METODO[pg.metodo] ?? pg.metodo}${pg.data ? ` em ${ddmm(pg.data)}` : ''}: ${formataDinheiro(pg.valor)}`)
  }
  if (pago) l.push('Pagamento quitado. Obrigado pela confiança!')
  else l.push(`*Falta pagar: ${formataDinheiro(falta(o))}*`)
  if (o.garantia) l.push(`Garantia: ${o.garantia}`)
  return l.join('\n')
}

/* ------------------------------------------------------------------ painel */

const ICONE_METODO: Record<MetodoPagamento, typeof Wallet> = {
  pix: QrCode, dinheiro: Banknote, cartao_credito: CreditCard, cartao_debito: CreditCard, boleto: FileText, link_pagamento: Link2,
}

function PainelOs({ o, hoje, podePagar, podeEditar, aoFechar, pracaNome, marca }: {
  o: OsLista; hoje: string; podePagar: boolean; podeEditar: boolean; aoFechar: () => void; pracaNome?: string; marca?: { nome: string; nome_curto: string }
}) {
  const router = useRouter()
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [pagando, setPagando] = useState(false)
  // parte "a receber" mais próxima: já vem escolhida ao registrar o recebimento
  const proxima = o.pagamentos.filter((x) => x.pendente).sort((x, y) => (x.vencimento ?? '').localeCompare(y.vencimento ?? ''))[0]
  const [metodo, setMetodo] = useState<MetodoPagamento>(proxima?.metodo ?? 'pix')
  const resta = falta(o)
  const sugerido = proxima ? Math.min(proxima.valor, resta) : resta
  const [valor, setValor] = useState(sugerido ? String(sugerido).replace('.', ',') : '')
  const [data, setData] = useState(hoje)
  const [copiado, setCopiado] = useState(false)

  const pago = o.status_pagamento === 'pago'
  const cor = COR_PAGAMENTO[o.status_pagamento]
  const texto = textoResumoOs(o, marca?.nome)
  const pct = daEmpresa(o) > 0 ? Math.min(o.valor_pago / daEmpresa(o), 1) : pago ? 1 : 0

  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 1600) } catch { toast('Não deu para copiar.', { tipo: 'erro' }) }
  }
  const salvarPagamento = () => {
    const v = parseDinheiro(valor)
    if (!v || v <= 0) { toast('Informe o valor recebido.', { tipo: 'erro' }); return }
    start(async () => {
      const r = await registrarPagamentoOs(o.id, { metodo, valor: v, data })
      if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
      toast(r.data.status_pagamento === 'pago' ? 'Pagamento registrado. OS quitada.' : 'Pagamento registrado.')
      setPagando(false)
      router.refresh()
    })
  }

  const titulo = pago
    ? `Pago${o.pagamentos.length ? ` · ${o.pagamentos.length} ${o.pagamentos.length === 1 ? 'pagamento' : 'pagamentos'}` : ''}`
    : `Próximo passo · receber ${formataDinheiro(resta)}`

  return (
    <>
      <PeekCabecalho titulo={o.chamado.nome_contato || 'Sem nome'} aoFechar={aoFechar}
        acoes={podeEditar ? (
          <Link href={`/chamados?id=${o.chamado.id}&os=1&praca=${o.chamado.praca_id}`} className={`${btn.secundario} h-8 px-3 text-[12.5px]`} data-testid="editar-os" title="Editar a OS (serviços, valores, técnicos, pagamento)">
            <Pencil size={13} /> Editar OS
          </Link>
        ) : undefined}
        sub={<span className="num">{numeroCurto(o.numero)} · {numeroCurto(o.chamado.numero)} · {[pracaNome, marca?.nome_curto].filter(Boolean).join(' · ')} · {ddmm(o.data_execucao)}{o.tecnico_nome ? ` com ${tecnicosDaOs(o)}` : ''}</span>} />
      <PeekCorpo>
        {/* total + barra do que já entrou */}
        <div className="px-[22px] pb-3.5">
          <div className="flex items-end justify-between gap-3">
            <p className="num font-display text-[30px] font-bold leading-none tracking-[-0.035em]">{formataDinheiro(o.total)}</p>
            <span className="pill mb-0.5" style={{ '--st': cor } as CSSProperties}>{ROTULO_PAGAMENTO[o.status_pagamento]}</span>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-chip">
            <motion.div className="h-full rounded-full" style={{ background: cor }} initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }} />
          </div>
          <p className="num mt-1.5 flex justify-between text-[11.5px] text-faint">
            <span>recebido {formataDinheiro(o.valor_pago)}</span>
            <span>{pago ? 'quitado' : `falta ${formataDinheiro(resta)}`}</span>
          </p>
          {daEmpresa(o) < o.total && (
            <p className="num mt-1 text-[11.5px] text-soft">
              Terceirizado{o.terceiro_nome ? ` (${o.terceiro_nome})` : ''}: {o.terceiro_valor ? `${formataDinheiro(o.terceiro_valor)} com o terceiro` : ''}
              {o.terceiro_valor && o.aluguel_maquina ? ' · ' : ''}{o.aluguel_maquina ? `${formataDinheiro(o.aluguel_maquina)} de aluguel` : ''} · <b className="text-fg">{formataDinheiro(daEmpresa(o))} pra empresa</b>
            </p>
          )}
        </div>

        {/* documento da OS: ver/baixar PDF e mandar ao cliente para assinar */}
        <div className="flex gap-2 px-[22px] pb-3.5" data-testid="acoes-documento-os">
          <Link href={`/os/${o.id}/imprimir`} className={`${btn.secundario} flex-1`}><FileText size={15} /> Ver / baixar PDF</Link>

          {o.token_publico && (
            <a target="_blank" rel="noopener" className={`${btn.primario} flex-1`}
              href={(o.chamado.telefone && linkWhatsappCliente(o.chamado.telefone, textoWhatsappAssinatura(o.numero, linkAssinatura(o.token_publico))))
                || linkWhatsappCompartilhar(textoWhatsappAssinatura(o.numero, linkAssinatura(o.token_publico)))}>
              <Send size={15} /> {o.assinado_em ? 'Reenviar ao cliente' : 'Enviar ao cliente'}
            </a>
          )}
        </div>
        {o.assinado_em && (
          <p className="-mt-1.5 px-[22px] pb-3 text-[12px] font-semibold text-positive">
            ✓ Assinada pelo cliente{o.assinado_nome ? ` (${o.assinado_nome})` : ''}
          </p>
        )}

        <Proximo titulo={titulo}>
          <AnimatePresence mode="wait" initial={false}>
            {pagando ? (
              <motion.div key="form" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }} className="mt-2.5">
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Forma de pagamento">
                  {METODOS.map((m) => {
                    const Ic = ICONE_METODO[m.v]
                    return (
                      <button key={m.v} type="button" role="radio" aria-checked={metodo === m.v} onClick={() => setMetodo(m.v)} className={chipFiltro(metodo === m.v)}>
                        <Ic size={13} /> {m.l}
                      </button>
                    )
                  })}
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-[11.5px] text-faint">Valor
                    <input autoFocus className={`${inputCls} num bg-surface`} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
                  </label>
                  <label className="flex flex-col gap-1 text-[11.5px] text-faint">Data
                    <input type="date" className={`${inputCls} num bg-surface`} value={data} max={hoje} onChange={(e) => setData(e.target.value)} />
                  </label>
                </div>
                <div className="mt-2.5 flex gap-2">
                  <button type="button" className={`${tinta} flex-1`} disabled={pendente} onClick={salvarPagamento}><Check size={15} /> {pendente ? 'Salvando…' : 'Salvar pagamento'}</button>
                  <button type="button" className={btn.fantasma} onClick={() => setPagando(false)}>Cancelar</button>
                </div>
              </motion.div>
            ) : (
              <motion.div key="acoes" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
                <Bolha>{texto}</Bolha>
                <div className="mt-3 flex gap-2">
                  {!pago && podePagar && (
                    <button type="button" className={`${tinta} flex-1`} onClick={() => setPagando(true)}><Wallet size={15} /> Registrar pagamento</button>
                  )}
                  <a href={linkWhatsapp(o.chamado.telefone, texto)} target="_blank" rel="noopener noreferrer"
                    className={`${pago || !podePagar ? tinta : btn.secundario} flex-1`}>
                    <Send size={15} /> {pago ? 'Enviar recibo no WhatsApp' : 'Enviar resumo'}
                  </a>
                </div>
                <div className="mt-1.5 flex justify-center">
                  <button type="button" className={`${btn.fantasma} ${btn.pequeno}`} onClick={copiar}>
                    {copiado ? <Check size={13} /> : <Copy size={13} />} {copiado ? 'Copiado' : 'Copiar resumo'}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </Proximo>

        <div className="mt-4 flex flex-col gap-4">
          <PeekSecao titulo={`Serviços · ${o.itens.length}`}>
            <ul className="px-[22px]">
              {o.itens.map((i) => (
                <li key={i.id} className="flex items-baseline gap-3 py-1.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] leading-snug">{i.descricao}</span>
                    {i.quantidade !== 1 && <span className="num block text-[12px] text-faint">{String(i.quantidade).replace('.', ',')}{i.unidade !== 'UN' ? ` ${i.unidade.toLowerCase()}` : ''} × {formataDinheiro(i.valor_unitario)}</span>}
                  </span>
                  <span className="num shrink-0 text-[13.5px] font-medium">{formataDinheiro(i.total)}</span>
                </li>
              ))}
            </ul>
            {o.desconto > 0 && (
              <div className="mx-[22px] mt-1.5 border-t border-dashed border-line-strong pt-2 text-[13px] text-soft">
                <p className="flex justify-between"><span>Subtotal</span><span className="num">{formataDinheiro(o.subtotal)}</span></p>
                <p className="flex justify-between"><span>Desconto</span><span className="num">− {formataDinheiro(o.desconto)}</span></p>
              </div>
            )}
          </PeekSecao>

          <PeekSecao titulo="Pagamentos">
            {o.pagamentos.length ? (
              <ul className="px-[22px]">
                {o.pagamentos.map((pg, k) => {
                  const Ic = ICONE_METODO[pg.metodo] ?? Wallet
                  return (
                    <li key={k} className="flex items-center gap-3 py-1.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-chip text-soft"><Ic size={15} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px]">{ROTULO_METODO[pg.metodo] ?? pg.metodo}{pg.parcelas && pg.parcelas > 1 ? ` · ${pg.parcelas}x` : ''}
                          {pg.pendente && <span className="ml-1.5 rounded-full bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] px-2 py-0.5 text-[11px] font-semibold text-warning">a receber</span>}</span>
                        <span className="num block text-[12px] text-faint">{pg.pendente ? (pg.vencimento ? `vence ${ddmmaaaa(pg.vencimento)}` : 'sem vencimento') : pg.data ? ddmmaaaa(pg.data) : 'sem data'}</span>
                        {pg.metodo === 'link_pagamento' && (
                          <span className="num block text-[12px] text-soft">
                            {pg.juros ? 'com juros' : 'sem juros'}
                            {pg.valor_cobrado ? ` · cobrado ${formataDinheiro(pg.valor_cobrado)}` : ''}
                            {pg.valor_liquido ? ` · entrou líquido ${formataDinheiro(pg.valor_liquido)}` : ''}
                          </span>
                        )}
                      </span>
                      <span className="num text-[13.5px] font-medium">{formataDinheiro(pg.valor)}</span>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="px-[22px] pb-1 text-[13px] text-faint">{o.valor_pago > 0 ? `Constava como pago (${formataDinheiro(o.valor_pago)}), sem detalhe da forma.` : 'Nenhum pagamento registrado ainda.'}</p>
            )}
          </PeekSecao>

          <PeekSecao titulo={o.tecnico2_id ? 'Comissão · serviço dividido' : 'Comissão do técnico'}>
            <div className="space-y-2.5">
              {[
                { nome: o.tecnico_nome, pct: o.comissao_percentual, valor: o.comissao_valor, paga: o.comissao_paga, em: o.comissao_paga_em },
                ...(o.tecnico2_id ? [{ nome: o.tecnico2_nome, pct: o.comissao2_percentual ?? null, valor: o.comissao2_valor ?? 0, paga: !!o.comissao2_paga, em: o.comissao2_paga_em ?? null }] : []),
              ].map((c, i) => (
                <div key={i} className="flex items-center gap-3 px-[22px]">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium">{c.nome ?? 'Sem técnico'}</span>
                    <span className="num block text-[12px] text-faint">{c.pct !== null ? `${String(c.pct).replace('.', ',')}% sobre ${dinheiroCurto(o.tecnico2_id ? o.total / 2 : o.total)}${o.tecnico2_id ? ' (metade)' : ''}` : 'sem percentual'}</span>
                  </span>
                  <span className="text-right">
                    <span className="num block text-[13.5px] font-medium">{formataDinheiro(c.valor)}</span>
                    <span className={`block text-[12px] ${c.paga ? 'text-positive' : 'text-faint'}`}>{c.paga ? `paga${c.em ? ` em ${ddmm(c.em)}` : ''}` : 'a pagar'}</span>
                  </span>
                </div>
              ))}
            </div>
          </PeekSecao>
        </div>

        <div className="mt-4 border-t border-line">
          <InfoGrade>
            <Info rotulo="Telefone"><span className="num">{formataTelefone(o.chamado.telefone) || '—'}</span></Info>
            <Info rotulo="Executada em"><span className="num">{ddmmaaaa(o.data_execucao)}</span></Info>
            <Info rotulo="Endereço" largo>{enderecoCurto(o.chamado) || '—'}</Info>
            {o.garantia && <Info rotulo="Garantia">{o.garantia}</Info>}
            {o.observacoes && <Info rotulo="Observações" largo><span className="font-normal">{o.observacoes}</span></Info>}
          </InfoGrade>
        </div>
        <div className="px-[22px]">
          <Link href={`/chamados?id=${o.chamado_id}`} className={`${btn.secundario} w-full`}>
            Abrir chamado {numeroCurto(o.chamado.numero)} <ArrowUpRight size={15} />
          </Link>
        </div>
      </PeekCorpo>
    </>
  )
}

/** Filtro compacto: "Técnico: Todos ▾" (select nativo — no celular abre a lista do sistema). Escuro quando está filtrando. */
function Seletor({ rotulo, valor, ativo, aoMudar, children, testid }: {
  rotulo: string; valor: string; ativo: boolean; aoMudar: (v: string) => void; children: React.ReactNode; testid?: string
}) {
  return (
    <label className={`relative inline-flex h-8 max-w-full shrink-0 items-center rounded-full pl-3.5 pr-8 text-[12.5px] transition-colors ${ativo ? 'bg-ink text-on-ink' : 'bg-chip text-soft hover:text-fg'}`}>
      <span className={`mr-1 ${ativo ? 'opacity-70' : 'text-faint'}`}>{rotulo}:</span>
      <select value={valor} onChange={(e) => aoMudar(e.target.value)} data-testid={testid} aria-label={rotulo}
        className={`absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0`}>
        {children}
      </select>
      <b className="pointer-events-none truncate font-semibold">{textoDaOpcao(children, valor)}</b>
      <ChevronDown size={14} strokeWidth={2.4} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 opacity-70" />
    </label>
  )
}

/** Texto da opção escolhida (procura dentro de <option>/<optgroup>), sem a contagem depois do "·" / "(". */
function textoDaOpcao(children: React.ReactNode, valor: string): string {
  let achado: string | null = null
  const visita = (n: React.ReactNode) => {
    Children.forEach(n, (c) => {
      if (achado !== null || !isValidElement(c)) return
      const pr = c.props as { value?: string; children?: React.ReactNode }
      if (c.type === 'optgroup') return visita(pr.children)
      if (c.type === 'option' && String(pr.value ?? '') === valor) {
        const t = Children.toArray(pr.children).join('')
        achado = t.replace(/\s*[·(].*$/, '')
      }
    })
  }
  visita(children)
  return achado ?? ''
}

function CaixaValor({ rotulo, valor, cor, detalhe, aoClicar, ativo = false, dica }: {
  rotulo: string; valor: number; cor: string; detalhe: string; aoClicar?: () => void; ativo?: boolean; dica?: string
}) {
  const miolo = (
    <>
      <p className="flex items-center gap-1.5 text-[12px] text-soft"><span className="size-2 shrink-0 rounded-full" style={{ background: cor }} />{rotulo}
        {aoClicar && <span className="ml-auto text-[11px] font-semibold" style={{ color: cor }}>{ativo ? 'ver todas ✕' : 'ver OS →'}</span>}</p>
      <p className="num mt-0.5 truncate font-display text-[22px] font-bold leading-tight tracking-[-0.03em]">{formataDinheiro(valor)}</p>
      <p className="num truncate text-[11.5px] text-faint">{detalhe}</p>
    </>
  )
  if (!aoClicar) return <div className="min-w-0 rounded-[20px] bg-surface-2 px-4 py-3">{miolo}</div>
  return (
    <button type="button" onClick={aoClicar} aria-pressed={ativo} title={dica}
      className={`min-w-0 rounded-[20px] bg-surface-2 px-4 py-3 text-left transition-shadow hover:shadow-[0_0_0_1px_var(--border-strong)] ${ativo ? 'shadow-[0_0_0_2px_var(--warning)]' : ''}`}>
      {miolo}
    </button>
  )
}

/** "Carlos" ou, no serviço dividido, "Carlos e Mayck". */
function tecnicosDaOs(o: OsLista): string | null {
  if (!o.tecnico_nome) return o.tecnico2_nome ?? null
  return o.tecnico2_nome ? `${o.tecnico_nome} e ${o.tecnico2_nome}` : o.tecnico_nome
}
