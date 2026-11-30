'use client'

import { useEffect, useRef, type CSSProperties } from 'react'
import Link from 'next/link'
import { motion } from 'motion/react'
import { STATUS_LABEL } from '@/lib/domain/status'
import type { StatusChamado } from '@/lib/types'

/* =====================================================================
   Linha do tempo do dia por técnico (Início e Agenda).
   Uma faixa por técnico, blocos posicionados pela hora agendada,
   cor pelo status, linha laranja "agora". Clicar abre o chamado.
   Recebe só dados prontos (dá para renderizar com dados fictícios).
   ===================================================================== */

export interface BlocoVisita {
  id: string
  /** "HH:MM" (ou null = sem hora marcada) */
  hora: string | null
  cliente: string
  status: StatusChamado
  tecnico_id: string | null
  bairro?: string | null
  problema?: string | null
  /** marca, só quando a tela mistura marcas e ela não é a do contexto */
  marca?: MarcaTag | null
}

export interface MarcaTag { nome: string; cor: string | null }

/** Etiqueta pequena da marca (quando a tela mistura SOS e Rápido). */
export function TagMarca({ m, className = '' }: { m: MarcaTag; className?: string }) {
  const cor = m.cor ?? 'var(--foreground-soft)'
  return (
    <span className={`inline-flex h-[18px] shrink-0 items-center rounded-full px-1.5 text-[10.5px] font-semibold ${className}`}
      style={{ color: cor, background: `color-mix(in srgb, ${cor} 13%, transparent)` }}>
      {m.nome}
    </span>
  )
}

export interface FaixaTecnico {
  id: string
  nome: string
  /** linha pequena abaixo do nome (ex.: praça, na visão da rede) */
  sub?: string | null
}

const SEM_TECNICO = '__sem__'
const OUTROS = '__outros__'

const paraMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}

interface Posicionado extends BlocoVisita { ini: number; fim: number; linha: number; semHora: boolean }

/** Distribui os blocos em sublinhas para não sobrepor (visitas encavaladas). */
function empilha(visitas: BlocoVisita[], inicio: number, fimDia: number, duracao: number): { blocos: Posicionado[]; linhas: number } {
  const ordenadas = visitas
    .map((v) => {
      const bruto = v.hora ? paraMin(v.hora) : inicio
      const ini = Math.min(Math.max(bruto, inicio), fimDia - 30)
      return { ...v, ini, fim: Math.min(ini + duracao, fimDia), semHora: !v.hora, linha: 0 }
    })
    .sort((a, b) => a.ini - b.ini)
  const finais: number[] = []
  for (const b of ordenadas) {
    let l = finais.findIndex((f) => f <= b.ini)
    if (l === -1) { l = finais.length; finais.push(0) }
    finais[l] = b.fim
    b.linha = l
  }
  return { blocos: ordenadas, linhas: Math.max(1, finais.length) }
}

export function TecnicosHoje({ faixas, visitas, agora, grande = false, inicio = 7, fim = 19, duracaoMin = 90, mostrarVazias = true }: {
  faixas: FaixaTecnico[]
  visitas: BlocoVisita[]
  /** "HH:MM" de São Paulo; só passe quando o dia mostrado for hoje */
  agora?: string | null
  grande?: boolean
  inicio?: number
  fim?: number
  duracaoMin?: number
  /** false = esconde técnicos sem visita */
  mostrarVazias?: boolean
}) {
  const iniMin = inicio * 60
  const fimMin = fim * 60
  const total = fimMin - iniMin
  const pct = (min: number) => ((min - iniMin) / total) * 100

  const conhecidos = new Set(faixas.map((f) => f.id))
  const porFaixa = new Map<string, BlocoVisita[]>()
  for (const v of visitas) {
    const chave = v.tecnico_id === null ? SEM_TECNICO : conhecidos.has(v.tecnico_id) ? v.tecnico_id : OUTROS
    porFaixa.set(chave, [...(porFaixa.get(chave) ?? []), v])
  }
  const todas: (FaixaTecnico & { especial?: 'sem' | 'outros' })[] = [
    ...faixas.filter((f) => mostrarVazias || porFaixa.has(f.id)),
    ...(porFaixa.has(OUTROS) ? [{ id: OUTROS, nome: 'Outros técnicos', especial: 'outros' as const }] : []),
    ...(porFaixa.has(SEM_TECNICO) ? [{ id: SEM_TECNICO, nome: 'Sem técnico', especial: 'sem' as const }] : []),
  ]

  const alturaLinha = grande ? 46 : 40
  const colNome = grande ? 'grid-cols-[96px_minmax(0,1fr)] sm:grid-cols-[148px_minmax(0,1fr)]' : 'grid-cols-[96px_minmax(0,1fr)] sm:grid-cols-[124px_minmax(0,1fr)]'
  // coluna de nomes presa à esquerda ao rolar; cobre o recuo do cartão e o vão até a faixa
  const presa = 'sticky -left-5 z-20 -ml-5 bg-surface pl-5 pr-3 sm:-left-6 sm:-ml-6 sm:pl-6'
  const minAgora = agora ? paraMin(agora) : null
  const mostraAgora = minAgora !== null && minAgora >= iniMin && minAgora <= fimMin
  const horas = Array.from({ length: Math.floor((fim - inicio) / 2) + 1 }, (_, i) => inicio + i * 2)
  const grade: CSSProperties = {
    backgroundImage: `repeating-linear-gradient(90deg, transparent 0 calc(100% / ${(fim - inicio) / 2} - 1px), var(--border) calc(100% / ${(fim - inicio) / 2} - 1px) calc(100% / ${(fim - inicio) / 2}))`,
  }

  // celular: a faixa rola de lado; começa mostrando o "agora"
  const rolagem = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = rolagem.current
    const linha = el?.querySelector<HTMLElement>('[data-agora]')
    if (!el || !linha || el.scrollWidth <= el.clientWidth) return
    el.scrollLeft += linha.getBoundingClientRect().left - el.getBoundingClientRect().left - el.clientWidth * 0.4
  }, [])

  if (!todas.length) {
    return <p className="py-10 text-center text-[13px] text-faint">Nenhum técnico cadastrado nesta praça.</p>
  }

  return (
    <div ref={rolagem} className="-mx-5 overflow-x-auto px-5 pb-1 sm:-mx-6 sm:px-6 [scrollbar-width:thin]">
      <div className={`relative ${grande ? 'min-w-[760px]' : 'min-w-[680px]'}`}>
        {/* régua de horas */}
        <div className={`grid ${colNome}`}>
          <span className={`${presa} self-stretch`} />
          <div className="relative mb-2 h-4 font-mono text-[11px] text-faint">
            {horas.map((h, i) => mostraAgora && Math.abs(h * 60 - minAgora!) < 35 ? null : (
              <span key={h} className="num absolute top-0" style={{ left: `${pct(h * 60)}%`, transform: i === 0 ? 'none' : i === horas.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)' }}>
                {String(h).padStart(2, '0')}h
              </span>
            ))}
          </div>
        </div>

        <div className="relative flex flex-col gap-2">
          {todas.map((f) => {
            const { blocos, linhas } = empilha(porFaixa.get(f.id) ?? [], iniMin, fimMin, duracaoMin)
            const sem = f.especial === 'sem'
            return (
              <div key={f.id} className={`grid ${colNome} items-center`}>
                <div className={`${presa} flex min-w-0 items-center gap-2 self-stretch`}>
                  <span className={`hidden size-[26px] shrink-0 place-items-center rounded-full sm:grid font-display text-[10px] font-semibold ${sem ? 'bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] text-warning' : 'bg-chip text-soft'}`}>
                    {sem ? '!' : f.nome.trim()[0]?.toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className={`block truncate text-[13px] font-medium ${sem ? 'text-warning' : ''}`}>{f.nome}</span>
                    {f.sub && <span className="block truncate text-[11px] text-faint">{f.sub}</span>}
                  </span>
                </div>
                <div className={`relative rounded-xl ${sem ? 'bg-[color-mix(in_srgb,var(--warning)_6%,var(--surface-2))]' : 'bg-surface-2'}`}
                  style={{ ...grade, height: linhas * alturaLinha }}>
                  {blocos.map((b, i) => (
                    <Bloco key={b.id} b={b} i={i} grande={grande}
                      estilo={{ left: `${pct(b.ini)}%`, width: `${pct(b.fim) - pct(b.ini)}%`, top: b.linha * alturaLinha + 4, height: alturaLinha - 8 }} />
                  ))}
                </div>
              </div>
            )
          })}

          {/* linha "agora" por cima de todas as faixas */}
          {mostraAgora && (
            <div className={`pointer-events-none absolute inset-0 grid ${colNome}`} aria-hidden>
              <span />
              <div className="relative">
                <motion.span data-agora initial={{ opacity: 0, scaleY: 0.6 }} animate={{ opacity: 1, scaleY: 1 }} transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }}
                  className="absolute -bottom-1.5 -top-1.5 z-10 w-[2px] origin-top rounded-full bg-primary" style={{ left: `${pct(minAgora!)}%` }}>
                  <span className="absolute -top-[19px] left-1/2 -translate-x-1/2 rounded-full bg-surface px-1 text-[10px] font-semibold text-primary">agora</span>
                </motion.span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Bloco({ b, i, grande, estilo }: { b: Posicionado; i: number; grande: boolean; estilo: CSSProperties }) {
  const cancelado = b.status === 'cancelado'
  const titulo = [b.semHora ? 'sem hora' : b.hora, b.cliente, b.problema, b.bairro, STATUS_LABEL[b.status], b.marca?.nome].filter(Boolean).join(' · ')
  return (
    <motion.div initial={{ opacity: 0, x: -6 }} animate={{ opacity: cancelado ? 0.55 : 1, x: 0 }}
      transition={{ duration: 0.28, delay: Math.min(i, 8) * 0.03, ease: [0.2, 0.8, 0.2, 1] }}
      className="absolute z-[1] min-w-[64px] hover:z-[2]" style={estilo}>
      <Link href={`/chamados?id=${b.id}`} title={titulo}
        className={`group flex h-full flex-col justify-center overflow-hidden whitespace-nowrap rounded-[10px] border-l-[3px] pl-2 pr-2 [--mix:13%] transition-[box-shadow,filter] hover:shadow-[0_6px_16px_-8px_rgba(0,0,0,.35)] hover:brightness-[.98] dark:[--mix:22%] dark:hover:brightness-110 ${b.semHora ? 'border-dashed' : ''}`}
        style={{ '--c': `var(--st-${b.status})`, borderLeftColor: 'var(--c)', background: 'color-mix(in srgb, var(--c) var(--mix), var(--surface))' } as CSSProperties}>
        <span className={`flex min-w-0 items-center gap-1.5 text-[12px] font-semibold leading-tight ${cancelado ? 'line-through decoration-1' : ''}`}>
          {b.marca && <span className="size-1.5 shrink-0 rounded-full" style={{ background: b.marca.cor ?? 'var(--foreground-soft)' }} />}
          <span className="truncate">{b.cliente}</span>
          {b.status === 'no_local' && (
            <span className="relative ml-auto flex size-1.5 shrink-0">
              <span className="absolute inset-0 animate-ping rounded-full" style={{ background: 'var(--c)' }} />
              <span className="relative size-1.5 rounded-full" style={{ background: 'var(--c)' }} />
            </span>
          )}
        </span>
        <span className="num truncate text-[10.5px] leading-tight text-soft">
          {b.semHora ? 'sem hora' : b.hora}{grande && b.bairro ? ` · ${b.bairro}` : ''}
        </span>
      </Link>
    </motion.div>
  )
}

/** Legenda pequena das cores de status. */
export function LegendaStatus({ status = ['agendado', 'no_local', 'executado', 'cancelado'], className = '' }: { status?: StatusChamado[]; className?: string }) {
  return (
    <ul className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-soft ${className}`}>
      {status.map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className="size-2 rounded-[3px]" style={{ background: `var(--st-${s})` }} />{STATUS_LABEL[s]}
        </li>
      ))}
    </ul>
  )
}
