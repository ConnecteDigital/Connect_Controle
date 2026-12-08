'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Check, MapPin, MessageCircle, Phone, RotateCcw, Search, Send, Sparkles, X } from 'lucide-react'
import { diaIso } from '@/lib/domain/turno'
import { dataBR } from '@/lib/domain/romaneio'
import { SITUACOES_CHAMADO, foiRecusado, motivoRecusa, situacaoDe, type SituacaoChamado } from '@/lib/domain/situacao'
import { formataTelefone } from '@/lib/domain/telefone'
import { zonaDe, type ZonaCurta } from '@/lib/domain/zonas'
import type { BaseCurta } from '@/lib/domain/bases'
import type { ChavePeriodo } from '@/lib/domain/periodo'
import { FiltroPeriodo } from '@/components/FiltroPeriodo'
import { useAtalho } from '@/components/Toast'
import { Segmentado, StatusPill, Vazio, chipFiltro, segItem } from '@/components/ui'
import { AreaPeek, FolhaLista, GrupoDia, linhaLista } from '@/components/peek'
import { PeekChamado, type DadosPeek } from './PeekChamado'
import type { Cadastros } from '@/lib/db/cadastros'
import type { Chamado, Contexto } from '@/lib/types'
import { LancarRetorno } from '@/components/chamado/LancarRetorno'
import { alternarRomaneio } from '@/app/actions/chamados'

const DIA = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

function rotuloDia(d: string, hoje: string): string {
  const [y, m, dd] = hoje.split('-').map(Number)
  const desloca = (n: number) => new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10)
  if (d === hoje) return 'Hoje'
  if (d === desloca(-1)) return 'Ontem'
  if (d === desloca(1)) return 'Amanhã'
  return `${DIA[diaIso(d)]} ${dataBR(d).slice(0, 5)}`
}

/**
 * Grupos da lista: por dia do contato; no filtro "Agendado", pelo dia da
 * visita — hoje (por horário) → amanhã → dias seguintes → anteriores não concluídos.
 */
type Grupo = { dia: string; itens: Chamado[]; atrasado?: boolean; enviado?: boolean }
function agrupar(chamados: Chamado[], porVisita: boolean, hoje: string, enviado: (c: Chamado) => boolean = () => false): Grupo[] {
  if (!porVisita) {
    // executados (serviço feito) descem para um bloco separado no fim
    const porContato = (lista: Chamado[], ok: boolean): Grupo[] => {
      const out: Grupo[] = []
      for (const c of lista) {
        const g = out[out.length - 1]
        if (g?.dia === c.data_contato) g.itens.push(c)
        else out.push({ dia: c.data_contato, itens: [c], enviado: ok })
      }
      return out
    }
    const feito = (c: Chamado) => situacaoDe(c) === 'aprovado'
    return [...porContato(chamados.filter((c) => !feito(c)), false), ...porContato(chamados.filter(feito), true)]
  }
  // romaneio já enviado (check verde) desce para um bloco separado no fim
  const porDia = (lista: Chamado[], ok: boolean): Grupo[] => {
    const m = new Map<string, Chamado[]>()
    for (const c of lista) {
      const d = c.agendado_data ?? c.data_contato
      m.set(d, [...(m.get(d) ?? []), c])
    }
    const dias = [...m.keys()]
    const ordem = [...dias.filter((d) => d >= hoje).sort(), ...dias.filter((d) => d < hoje).sort().reverse()]
    return ordem.map((d) => ({
      dia: d, atrasado: d < hoje, enviado: ok,
      itens: [...m.get(d)!].sort((a, b) => (a.agendado_hora ?? '99').localeCompare(b.agendado_hora ?? '99')),
    }))
  }
  return [...porDia(chamados.filter((c) => !enviado(c)), false), ...porDia(chamados.filter(enviado), true)]
}

/** A organização por visita começou em 01/12/2026 (antes disso fica só no histórico). */
const INICIO_AGENDA = '2026-12-01'

export interface ListaProps {
  /** gestor: mostra o selo "IA" nos chamados feitos com a IA */
  verIa?: boolean
  todos: Chamado[]
  per: ChavePeriodo
  de?: string
  ate?: string
  periodoLabel: string | null
  status: SituacaoChamado | null
  q?: string
  pracaNome?: string
  marcaNome?: string
  cad: Pick<Cadastros, 'pracas' | 'marcas' | 'sites' | 'regioes' | 'tecnicos' | 'motivos' | 'servicos'>
  /** detalhes do chamado em `?id=` (carregados no servidor) */
  detalhe: DadosPeek | null
  selecionado: string | null
  destaqueRomaneio?: boolean
  /** veio do "Aprovado" no novo chamado: abre a OS direto */
  abrirOs?: boolean
  podeOperar: boolean
  hoje: string
  /** gestores: bases e marcas à mostra na própria tela (como na de OS) */
  rede?: { pracaSel: string | null; marcaSel: string | null; bases: BaseCurta[]; marcas: { id: string; nome: string; cor: string | null }[] } | null
  /** zonas da praça mostrada (Rio) — vazio nas outras */
  zonas?: ZonaCurta[]
  /** zona escolhida (?zona=) */
  zonaSel?: string | null
  /** a base mostrada cobre várias cidades (ES): filtro por cidade */
  porCidade?: boolean
  /** cidade escolhida (?cidade=) */
  cidadeSel?: string | null
  /** praça × marca do topo (retorno de cliente que não está no sistema) */
  contexto?: Contexto | null
  /** ?retorno=<id>: abre o "Lançar retorno" com esse serviço */
  retornoInicial?: string | null
  /** visitas de hoje em diante (filtro "Agendado" mostra a agenda: hoje, amanhã...) */
  agendadosProximos?: Chamado[]
}

export function ListaChamados({ todos, per, de, ate, periodoLabel, status, q, pracaNome, marcaNome, cad, detalhe, selecionado, destaqueRomaneio, abrirOs, podeOperar, hoje, rede, zonas = [], zonaSel = null, porCidade = false, cidadeSel = null, contexto = null, retornoInicial = null, agendadosProximos = [], verIa = false }: ListaProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [, start] = useTransition()
  // seleção otimista: o painel abre na hora com os dados da linha; o resto chega do servidor
  const [sel, setSel] = useState<string | null>(selecionado)
  const [selServidor, setSelServidor] = useState(selecionado)
  if (selServidor !== selecionado) { setSelServidor(selecionado); setSel(selecionado) }
  const [busca, setBusca] = useState(q ?? '')
  const [retornoAberto, setRetornoAberto] = useState(!!retornoInicial)
  const [retornoDe, setRetornoDe] = useState<string | null>(retornoInicial ?? null)

  // zona (Rio) filtra tudo, inclusive as contagens; a situação filtra só a lista
  const mesmaCidade = (a: string | null, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()
  const doLocal = useCallback((lista: Chamado[]) => {
    if (zonaSel) return lista.filter((c) => c.regiao_id === zonaSel)
    if (cidadeSel) return lista.filter((c) => (c.cidade ?? '').trim().toLowerCase() === cidadeSel.trim().toLowerCase())
    return lista
  }, [zonaSel, cidadeSel])
  const daZona = useMemo(() => doLocal(todos), [todos, doLocal])
  // "Agendado" = agenda: visitas de hoje em diante + agendados do período (sem repetir)
  const agenda = useMemo(() => {
    const m = new Map<string, Chamado>()
    for (const c of [...agendadosProximos, ...todos.filter((x) => situacaoDe(x) === 'agendado')]) {
      // a agenda nova começa em 01/12: visitas de antes disso não entram
      if ((c.agendado_data ?? '') >= INICIO_AGENDA) m.set(c.id, c)
    }
    return doLocal([...m.values()])
  }, [agendadosProximos, todos, doLocal])
  // cidades que aparecem no período (as com mais chamados primeiro)
  const cidades = useMemo(() => {
    if (!porCidade) return []
    const m = new Map<string, number>()
    for (const c of todos) { const k = c.cidade?.trim(); if (k) m.set(k, (m.get(k) ?? 0) + 1) }
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [todos, porCidade])
  const pracaPorCidade = (id: string) => cad.pracas.find((x) => x.id === id)?.por_cidade
  const chamados = useMemo(() => (status === 'agendado' ? agenda : status ? daZona.filter((c) => situacaoDe(c) === status) : daZona), [daZona, status, agenda])
  const conta = (s: SituacaoChamado) => (s === 'agendado' ? agenda.length : daZona.filter((c) => situacaoDe(c) === s).length)
  const corSit = (s: SituacaoChamado) => SITUACOES_CHAMADO.find((x) => x.v === s)?.cor
  const zona = (id: string | null) => zonaDe(cad.regioes, id)
  // check do romaneio (só agendados): troca na hora e grava em segundo plano
  const [romaneios, setRomaneios] = useState<Record<string, boolean>>({})
  const romaneioEnviado = (c: Chamado) => romaneios[c.id] ?? !!c.romaneio_enviado_em
  const grupos = useMemo(
    () => agrupar(chamados, status === 'agendado', hoje, (c) => c.status === 'agendado' && (romaneios[c.id] ?? !!c.romaneio_enviado_em)),
    [chamados, status, hoje, romaneios],
  )
  const trocarRomaneio = (id: string, enviado: boolean) => {
    setRomaneios((r) => ({ ...r, [id]: enviado }))
    void alternarRomaneio(id, enviado).then((r) => {
      if (!r.ok) setRomaneios((x) => ({ ...x, [id]: !enviado }))
      else start(() => router.refresh())
    })
  }
  // "Todas as bases": etiqueta colorida da base antes do nome
  const todasBases = !!rede && rede.pracaSel === null
  const baseDe = (id: string) => rede?.bases.find((b) => b.id === id)
  const corMarca = (id: string) => rede?.marcas.find((m) => m.id === id)?.cor ?? cad.marcas.find((m) => m.id === id)?.cor ?? undefined
  const tecnico = (id: string | null) => cad.tecnicos.find((t) => t.id === id)?.nome

  const url = useCallback((mudar: Record<string, string | null>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries({ p: per, de: per === 'custom' ? de ?? null : null, ate: per === 'custom' ? ate ?? null : null, s: status, q: q ?? null, praca: rede ? rede.pracaSel ?? 'todas' : null, marca: rede ? rede.marcaSel ?? 'todas' : null, zona: zonaSel, cidade: cidadeSel, id: sel, ...mudar })) if (v) p.set(k, v)
    const qs = p.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }, [per, de, ate, status, q, sel, pathname, rede, zonaSel, cidadeSel])

  const selecionar = useCallback((id: string | null) => {
    setSel(id)
    start(() => router.replace(url({ id, romaneio: null }), { scroll: false }))
  }, [router, url])

  // navegação por teclado: j/k ou setas
  const lista = useRef<HTMLDivElement>(null)
  const mover = (d: 1 | -1) => {
    if (!chamados.length) return
    const ordem = grupos.flatMap((g) => g.itens)
    const i = ordem.findIndex((c) => c.id === sel)
    const prox = ordem[Math.min(Math.max(i + d, 0), ordem.length - 1)] ?? ordem[0]
    selecionar(prox.id)
    lista.current?.querySelector(`[data-id="${prox.id}"]`)?.scrollIntoView({ block: 'nearest' })
  }
  useAtalho('j', () => mover(1))
  useAtalho('k', () => mover(-1))
  useAtalho('arrowdown', () => mover(1))
  useAtalho('arrowup', () => mover(-1))

  // busca com debounce, sem perder o foco
  useEffect(() => {
    if ((q ?? '') === busca) return
    const t = setTimeout(() => start(() => router.replace(url({ q: busca || null, id: null }), { scroll: false })), 280)
    return () => clearTimeout(t)
  }, [busca, q, router, url])

  const base = chamados.find((c) => c.id === sel) ?? todos.find((c) => c.id === sel) ?? (detalhe?.chamado.id === sel ? detalhe.chamado : null)

  const aberto = !!base

  const folha = (
    <FolhaLista
      titulo="Chamados"
      sub={<>{pracaNome} · {marcaNome} <span className="text-faint">· <span className="num">{todos.length}</span> {periodoLabel ? periodoLabel.toLowerCase() : 'no total'}</span></>}
      direita={
        <>
          {podeOperar && contexto && (
            <button type="button" onClick={() => { setRetornoDe(null); setRetornoAberto(true) }} data-testid="lancar-retorno"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[13px] font-semibold shadow-[inset_0_0_0_1px_var(--border-strong)] transition-colors hover:bg-chip">
              <RotateCcw size={14} /> Lançar retorno
            </button>
          )}
          <label className="relative block">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, telefone, nº, bairro"
              className="h-9 w-[200px] rounded-full bg-chip pl-9 pr-8 text-[13px] outline-none transition-[width,background,box-shadow] placeholder:text-faint focus:w-[240px] focus:bg-surface focus:shadow-[0_0_0_1px_var(--primary),0_0_0_4px_var(--primary-soft)] max-sm:w-[calc(100vw-64px)] max-sm:focus:w-[calc(100vw-64px)]" />
            {busca && <button type="button" onClick={() => setBusca('')} aria-label="Limpar busca" className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-faint hover:text-fg"><X size={13} /></button>}
          </label>
          <FiltroPeriodo comTudo chave={per} de={de} ate={ate} />
        </>
      }
      filtros={
        <div className="flex min-w-full flex-col gap-2">
        <div className="flex gap-1.5">
          {[{ valor: null as SituacaoChamado | null, label: 'Todos', n: daZona.length }, ...SITUACOES_CHAMADO.map((s) => ({ valor: s.v as SituacaoChamado | null, label: s.l, n: conta(s.v) }))]
            .filter((t) => t.valor !== 'terceirizado' || t.n > 0 || t.valor === status)
            .map((t) => (
              <Link key={t.label} href={url({ s: t.valor, id: null })} replace scroll={false} className={chipFiltro(status === t.valor)} data-testid={`filtro-${t.valor ?? 'todos'}`}>
                {t.valor && status !== t.valor && <span className="size-1.5 rounded-full" style={{ background: corSit(t.valor) }} />}
                {t.label} <em className="num not-italic opacity-60">{t.n}</em>
              </Link>
            ))}
        </div>
        {rede && (
          <div className="flex flex-wrap items-center gap-2" data-testid="filtro-bases">
            <Segmentado className="shrink-0">
              <Link href={url({ praca: 'todas', id: null })} replace scroll={false} className={segItem(rede.pracaSel === null)}>Todas as bases</Link>
              {rede.bases.map((b) => (
                <Link key={b.id} href={url({ praca: b.id, id: null })} replace scroll={false} className={segItem(rede.pracaSel === b.id)}>{b.nome}</Link>
              ))}
            </Segmentado>
            <Segmentado className="shrink-0">
              <Link href={url({ marca: 'todas', id: null })} replace scroll={false} className={segItem(rede.marcaSel === null)}>Todas as marcas</Link>
              {rede.marcas.map((m) => (
                <Link key={m.id} href={url({ marca: m.id, id: null })} replace scroll={false} className={segItem(rede.marcaSel === m.id)}>{m.nome}</Link>
              ))}
            </Segmentado>
          </div>
        )}
        {cidades.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="filtro-cidade">
            <span className="mr-0.5 text-[12px] font-medium text-faint">Cidade</span>
            <Link href={url({ cidade: null, id: null })} replace scroll={false} className={chipFiltro(!cidadeSel)}>Todas</Link>
            {cidades.map(([nome, n]) => (
              <Link key={nome} href={url({ cidade: cidadeSel && mesmaCidade(nome, cidadeSel) ? null : nome, id: null })} replace scroll={false}
                className={chipFiltro(!!cidadeSel && mesmaCidade(nome, cidadeSel))}>
                {nome} <em className="num not-italic opacity-60">{n}</em>
              </Link>
            ))}
          </div>
        )}
        {zonas.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="filtro-zona">
            <span className="mr-0.5 text-[12px] font-medium text-faint">Zona</span>
            <Link href={url({ zona: null, id: null })} replace scroll={false} className={chipFiltro(!zonaSel)}>Todas</Link>
            {zonas.map((z) => (
              <Link key={z.id} href={url({ zona: zonaSel === z.id ? null : z.id, id: null })} replace scroll={false} className={chipFiltro(zonaSel === z.id)}>
                {zonaSel !== z.id && <span className="size-1.5 rounded-full" style={{ background: z.cor }} />}
                {z.nome} <em className="num not-italic opacity-60">{todos.filter((c) => c.regiao_id === z.id).length}</em>
              </Link>
            ))}
          </div>
        )}
        </div>
      }
    >
      {!chamados.length ? (
        <Vazio titulo={q ? `Nada encontrado para “${q}”` : 'Nenhum chamado neste período'}>
          {q ? 'Tente outro trecho do nome ou do telefone, ou mude o período para “Tudo”.' : <>Aperte <b>N</b> ou o <b>+ Novo</b> quando o próximo contato chegar.</>}
        </Vazio>
      ) : (
        <div ref={lista} role="listbox" aria-label="Chamados">
          {grupos.map((g, gi) => (
            <div key={`${g.enviado ? 'ok' : 'pend'}-${g.dia}`}
              className={g.enviado ? `bg-[color-mix(in_srgb,var(--positive)_6%,transparent)] px-1 ${grupos[gi - 1]?.enviado ? '' : 'mt-4 rounded-t-[20px] pt-1'} ${grupos[gi + 1]?.enviado ? '' : 'rounded-b-[20px] pb-1'}` : ''}>
              {g.enviado && !grupos[gi - 1]?.enviado && (
                <p className="flex items-center gap-2 px-3 pb-1 pt-2.5 text-[12.5px] font-semibold text-positive" data-testid="bloco-romaneio-enviado">
                  <Check size={15} strokeWidth={3} /> {status === 'agendado' ? 'Romaneio enviado' : 'Executados'} · <span className="num">{grupos.filter((x) => x.enviado).reduce((n, x) => n + x.itens.length, 0)}</span>
                </p>
              )}
              <GrupoDia>
                {g.atrasado ? <span className="text-negative">Anterior · {rotuloDia(g.dia, hoje)} (não concluído)</span> : rotuloDia(g.dia, hoje)}
                {status === 'agendado' && !g.atrasado ? ' · visitas' : ''} · <span className="num">{g.itens.length}</span>
              </GrupoDia>
              {g.itens.map((c) => {
                const on = c.id === sel
                const sit = situacaoDe(c)
                const z = zona(c.regiao_id)
                return (
                  <div key={c.id} data-id={c.id} role="option" aria-selected={on} tabIndex={0}
                    onClick={() => selecionar(on ? null : c.id)} onKeyDown={(e) => e.key === 'Enter' && selecionar(c.id)}
                    className={`${linhaLista(on)} grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[48px_58px_minmax(0,1fr)_auto] ${aberto ? 'xl:grid-cols-[48px_58px_minmax(0,1.3fr)_minmax(0,1fr)_108px]' : 'lg:grid-cols-[48px_58px_minmax(0,1.3fr)_minmax(0,1.1fr)_120px_108px]'} lg:gap-x-3.5`}>
                    <span className="num text-[12.5px] text-soft">
                      {status === 'agendado' ? <b className="font-semibold text-fg" title="Hora da visita">{c.agendado_hora?.slice(0, 5) ?? '—'}</b> : c.hora_contato.slice(0, 5)}
                      <span className="mt-0.5 flex items-center gap-1 text-faint" title={c.canal === 'whatsapp' ? 'WhatsApp' : 'Ligação'}>
                        {c.canal === 'whatsapp' ? <MessageCircle size={11} /> : <Phone size={11} />}
                        {c.turno !== 'comercial' && <span className={`size-1.5 rounded-full ${c.turno === 'noite' ? 'bg-[var(--st-no_local)]' : 'bg-[var(--st-orcamento)]'}`} title={c.turno === 'noite' ? 'Noite' : 'Fim de semana'} />}
                      </span>
                    </span>
                    {/* nº do chamado (o que vai no romaneio como "ficha"), na cor da situação */}
                    <span className="num grid h-9 w-[58px] shrink-0 place-items-center rounded-xl text-[12px] font-bold tracking-[-0.01em] max-sm:hidden"
                      style={{ color: corSit(sit) ?? `var(--st-${c.status})`, background: `color-mix(in srgb, ${corSit(sit) ?? `var(--st-${c.status})`} 12%, transparent)` }}
                      title={`Chamado ${c.numero}`}>
                      {c.numero.replace(/^CH-/, '')}
                    </span>
                    <span className="min-w-0">
                      <b className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold">
                        {todasBases && baseDe(c.praca_id) && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-px text-[11px] font-bold"
                            style={{ color: baseDe(c.praca_id)!.cor, background: `color-mix(in srgb, ${baseDe(c.praca_id)!.cor} 13%, transparent)` }} title={baseDe(c.praca_id)!.nome}>
                            {baseDe(c.praca_id)!.curto}
                          </span>
                        )}
                        {rede && rede.marcaSel === null && <span className="size-1.5 shrink-0 rounded-full" style={{ background: corMarca(c.marca_id) }} title={cad.marcas.find((m) => m.id === c.marca_id)?.nome_curto} />}
                        <span className="truncate">{c.nome_contato || 'Sem nome'}</span>
                        {verIa && c.via_ia && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[color-mix(in_srgb,var(--primary)_14%,transparent)] px-1.5 py-px text-[10.5px] font-bold text-primary-ink"
                            title={`Feito com IA (${c.via_ia === 'gravacao' ? 'gravação' : c.via_ia === 'texto' ? 'conversa colada' : 'arquivo de áudio'}) · ${c.atendente_nome ?? ''}`} data-testid="selo-ia">
                            <Sparkles size={10} strokeWidth={2.6} />IA
                          </span>
                        )}
                        {c.retorno && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--st-no_local)_14%,transparent)] px-1.5 py-px text-[10.5px] font-bold text-[var(--st-no_local)]">
                            <RotateCcw size={10} strokeWidth={2.6} />Retorno
                          </span>
                        )}
                        {pracaPorCidade(c.praca_id) && c.cidade && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-chip px-1.5 py-px text-[10.5px] font-semibold text-soft" title={`Cidade: ${c.cidade}`}>
                            <MapPin size={10} />{c.cidade}
                          </span>
                        )}
                        {z && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-chip px-1.5 py-px text-[10.5px] font-semibold text-soft" title={`Zona: ${z.nome}`}>
                            <span className="size-1.5 rounded-full" style={{ background: z.cor }} />{z.nome}
                          </span>
                        )}
                        {c.marca_a_confirmar && <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--warning)_15%,transparent)] px-1.5 py-px text-[10.5px] font-semibold text-warning" title="Importado sem marca: confirme se foi SOS ou Rápido">marca?</span>}
                      </b>
                      <span className="num block truncate text-[12px] text-soft">
                        <span className={aberto ? '' : 'lg:hidden'}>{c.problema ? `${c.problema} · ` : ''}</span>
                        {formataTelefone(c.telefone) || c.numero}
                      </span>
                    </span>
                    <span className={`hidden min-w-0 text-[13px] ${aberto ? '' : 'lg:block'}`}>
                      <span className="block truncate">{c.problema || <span className="text-faint">sem problema informado</span>}</span>
                      <span className="block truncate text-[12px] text-soft">{c.bairro || c.cidade || '—'}</span>
                    </span>
                    <span className={`hidden min-w-0 text-[12.5px] ${aberto ? 'xl:block' : 'lg:block'}`}>
                      {c.agendado_data ? (
                        <>
                          <b className="num block truncate font-semibold">{rotuloDia(c.agendado_data, hoje)}{c.agendado_hora ? ` ${c.agendado_hora.slice(0, 5)}` : ''}</b>
                          <span className="block truncate text-soft">{[tecnico(c.tecnico_id), tecnico(c.tecnico2_id ?? null)].filter(Boolean).join(' e ') || 'técnico a definir'}</span>
                        </>
                      ) : <span className="text-faint">sem agenda</span>}
                    </span>
                    <span className="flex items-center gap-2 justify-self-end">
                    {c.status === 'agendado' && (
                      <BotaoRomaneio enviado={romaneioEnviado(c)} aoTrocar={(v) => trocarRomaneio(c.id, v)} />
                    )}
                    <span className="flex flex-col items-end gap-0.5">
                      {foiRecusado(c) ? (
                        <>
                          <span className="pill" style={{ '--st': 'var(--st-cancelado)' } as CSSProperties}>Recusado</span>
                          <span className="max-w-[120px] truncate text-[11px] text-soft" title={c.motivo_obs ?? undefined}>{motivoRecusa(c, cad.motivos)}</span>
                        </>
                      ) : sit === 'aprovado' ? (
                        <span className="pill" style={{ '--st': 'var(--st-executado)' } as CSSProperties}>{c.retorno ? 'Retorno feito' : 'Executado'}</span>
                      ) : <StatusPill status={c.status} />}
                    </span>
                    </span>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      )}
      {todos.length >= 1000 && <p className="py-3 text-center text-[12px] text-faint">Mostrando os 1.000 mais recentes. Use a busca ou um período menor.</p>}
    </FolhaLista>
  )

  return (
    <>
    {contexto && retornoAberto && (
      <LancarRetorno aberto={retornoAberto} aoFechar={() => setRetornoAberto(false)} contexto={contexto} origemId={retornoDe}
        cad={{ pracas: cad.pracas, marcas: cad.marcas, tecnicos: cad.tecnicos }} />
    )}
    <AreaPeek lista={folha} aberto={aberto} aoFechar={() => selecionar(null)}
      peek={base ? (
        <PeekChamado key={base.id} base={base} dados={detalhe} cad={cad} hoje={hoje} podeOperar={podeOperar}
          destaqueRomaneio={destaqueRomaneio && detalhe?.chamado.id === base.id}
          abrirOs={abrirOs && detalhe?.chamado.id === base.id} aoFechar={() => selecionar(null)}
          aoLancarRetorno={podeOperar ? (id) => { setRetornoDe(id); setRetornoAberto(true) } : undefined} />
      ) : null} />
    </>
  )
}

/** Check do romaneio na lista: vermelho = falta enviar no grupo; verde = enviado. */
function BotaoRomaneio({ enviado, aoTrocar }: { enviado: boolean; aoTrocar: (v: boolean) => void }) {
  return (
    <button type="button" data-testid="check-romaneio"
      onClick={(e) => { e.stopPropagation(); aoTrocar(!enviado) }} onKeyDown={(e) => e.stopPropagation()}
      title={enviado ? 'Romaneio enviado no grupo (clique para desmarcar)' : 'Romaneio ainda não enviado (clique quando enviar)'}
      aria-label={enviado ? 'Romaneio enviado' : 'Romaneio não enviado'} aria-pressed={enviado}
      className={`grid size-7 shrink-0 place-items-center rounded-full transition-colors ${enviado
        ? 'bg-positive text-white'
        : 'bg-[color-mix(in_srgb,var(--negative)_12%,transparent)] text-negative shadow-[inset_0_0_0_1.5px_var(--negative)] hover:bg-[color-mix(in_srgb,var(--negative)_20%,transparent)]'}`}>
      {enviado ? <Check size={15} strokeWidth={3} /> : <Send size={13} strokeWidth={2.4} />}
    </button>
  )
}
