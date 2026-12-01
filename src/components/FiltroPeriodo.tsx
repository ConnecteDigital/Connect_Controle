'use client'

import { useEffect, useRef, useState, useTransition, type CSSProperties } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Segmentado, segItem } from '@/components/ui'
import { hojeSP, rotuloIntervalo, ROTULO_PERIODO, type Atalho, type ChavePeriodo } from '@/lib/domain/periodo'

/* =====================================================================
   Filtro de período usado em todas as telas com data.
   Poucos atalhos à mostra (Hoje · Ontem · Este mês) e um botão de
   calendário que abre: calendário para escolher um intervalo (clica no
   começo e no fim) + atalhos (Esta semana, Mês passado, Este ano...).
   Mexe só na URL (?p=<atalho|tudo|custom>&de=&ate=); a página (servidor)
   lê com lerPeriodo() de '@/lib/domain/periodo'.
   ===================================================================== */

type Opcao = Atalho | 'tudo'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const DIAS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** Semanas (segunda a domingo) do mês; null = casa vazia. */
function semanasDoMes(y: number, m: number): (string | null)[][] {
  const dias = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const primeiro = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7 // 0 = segunda
  const casas: (string | null)[] = Array.from({ length: primeiro }, () => null)
  for (let d = 1; d <= dias; d++) casas.push(iso(y, m, d))
  while (casas.length % 7) casas.push(null)
  return Array.from({ length: casas.length / 7 }, (_, i) => casas.slice(i * 7, i * 7 + 7))
}

export function FiltroPeriodo({
  chave, de, ate, rapidos = ['hoje', 'ontem', 'mes'], atalhos, comTudo = false, limpar = ['id'], className = '',
}: {
  /** o que está escolhido agora (vem de lerPeriodo().chave) */
  chave: ChavePeriodo
  /** início/fim do período atual (yyyy-mm-dd) — marca o calendário e o rótulo do intervalo livre */
  de?: string | null
  ate?: string | null
  /** atalhos à mostra ao lado do calendário */
  rapidos?: Opcao[]
  /** atalhos dentro do calendário (padrão: semana, mês passado, ano, ano passado [, tudo]) */
  atalhos?: Opcao[]
  /** mostra "Tudo" (sem limite de datas) dentro do calendário */
  comTudo?: boolean
  /** parâmetros da URL que saem ao trocar o período (ex.: item aberto no painel lateral) */
  limpar?: string[]
  className?: string
}) {
  const router = useRouter()
  const caminho = usePathname()
  const params = useSearchParams()
  const [pendente, iniciar] = useTransition()
  const [aberto, setAberto] = useState(false)
  // abre para o lado que tem espaço (botão à direita da tela → alinha pela direita)
  // posição na tela (fixed): não é cortado por cartões com overflow escondido
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const caixa = useRef<HTMLDivElement>(null)

  const hoje = hojeSP()
  const lista: Opcao[] = atalhos ?? (['semana', 'mes_passado', 'ano', 'ano_passado', ...(comTudo ? ['tudo' as const] : [])] as Opcao[])
  const noCalendario = chave === 'custom' || !rapidos.includes(chave)
  const rotuloBotao = chave === 'custom' && de && ate ? rotuloIntervalo(de, ate) : noCalendario && chave !== 'custom' ? ROTULO_PERIODO[chave] : null

  // calendário: mês à mostra e o clique de início pendente
  const base = de ?? hoje
  const [mes, setMes] = useState(() => ({ y: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) }))
  const [inicioSel, setInicioSel] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)

  function ir(p: ChavePeriodo, d?: string, a?: string) {
    const q = new URLSearchParams(params.toString())
    q.set('p', p)
    if (p === 'custom' && d && a) { q.set('de', d); q.set('ate', a) } else { q.delete('de'); q.delete('ate') }
    for (const k of limpar) q.delete(k)
    setAberto(false)
    setInicioSel(null)
    iniciar(() => router.push(`${caminho}?${q.toString()}`, { scroll: false }))
  }

  function abrir() {
    const r = caixa.current?.getBoundingClientRect()
    if (r) {
      const largura = Math.min(560, window.innerWidth - 24)
      // cabe começando no filtro? senão alinha pela direita dele
      const left = r.left + largura <= window.innerWidth - 12 ? r.left : Math.max(12, r.right - largura)
      setPos({ top: r.bottom + 8, left })
    }
    const b = de ?? hoje
    setMes({ y: Number(b.slice(0, 4)), m: Number(b.slice(5, 7)) })
    setInicioSel(null)
    setAberto((v) => !v)
  }

  function clicarDia(d: string) {
    if (!inicioSel) { setInicioSel(d); return }
    const [a, b] = inicioSel <= d ? [inicioSel, d] : [d, inicioSel]
    ir('custom', a, b)
  }

  function mudarMes(delta: number) {
    setMes(({ y, m }) => {
      const t = m + delta
      return t < 1 ? { y: y - 1, m: 12 } : t > 12 ? { y: y + 1, m: 1 } : { y, m: t }
    })
  }

  // fecha com Esc e clicando fora
  useEffect(() => {
    if (!aberto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false) }
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false) }
    window.addEventListener('keydown', tecla)
    document.addEventListener('mousedown', fora)
    return () => { window.removeEventListener('keydown', tecla); document.removeEventListener('mousedown', fora) }
  }, [aberto])

  // faixa destacada: escolha em andamento (início + dia sob o mouse) ou o período atual
  const [fx0, fx1] = inicioSel
    ? (sobre && sobre < inicioSel ? [sobre, inicioSel] : [inicioSel, sobre ?? inicioSel])
    : [de ?? null, ate ?? null]

  return (
    <div ref={caixa} className={`relative flex max-w-full items-center gap-1.5 ${pendente ? 'opacity-70' : ''} ${className}`}>
      <div className="no-scrollbar min-w-0 overflow-x-auto">
        <Segmentado>
          {rapidos.map((r) => (
            <button key={r} type="button" onClick={() => ir(r)} aria-pressed={chave === r} className={segItem(chave === r)}>
              {ROTULO_PERIODO[r]}
            </button>
          ))}
        </Segmentado>
      </div>
      <button type="button" onClick={abrir} aria-expanded={aberto} aria-label="Escolher período no calendário"
        className={`inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] transition-colors ${
          rotuloBotao ? 'bg-ink font-semibold text-on-ink' : aberto ? 'bg-surface text-fg shadow-[0_0_0_1.5px_var(--border-strong)]' : 'bg-chip text-soft hover:text-fg'}`}>
        <CalendarDays size={15} />
        {rotuloBotao && <span className="num whitespace-nowrap">{rotuloBotao}</span>}
      </button>

      {aberto && (
        <>
          <div className="fixed inset-0 z-40 bg-[#141210]/30 sm:hidden" onClick={() => setAberto(false)} />
          <div role="dialog" aria-label="Período" style={{ '--fp-top': `${pos?.top ?? 0}px`, '--fp-left': `${pos?.left ?? 12}px` } as CSSProperties}
            className={`fixed inset-x-0 bottom-0 z-50 rounded-t-[26px] bg-surface p-4 pb-safe shadow-float sm:inset-x-auto sm:bottom-auto sm:top-[var(--fp-top)] sm:left-[var(--fp-left)] sm:w-[min(560px,calc(100vw-24px))] sm:rounded-[22px] sm:p-4`}>
            <div className="mb-3 flex items-center justify-between sm:hidden">
              <p className="font-display text-[16px] font-bold tracking-[-0.02em]">Período</p>
              <button type="button" onClick={() => setAberto(false)} className="grid size-8 place-items-center rounded-full bg-chip text-soft" aria-label="Fechar"><X size={16} /></button>
            </div>
            <div className="flex flex-col gap-4 sm:flex-row">
              {/* atalhos */}
              <div className="flex flex-wrap gap-1.5 sm:w-[150px] sm:flex-col sm:flex-nowrap sm:border-r sm:border-line sm:pr-3">
                {[...rapidos.filter((r) => !lista.includes(r)), ...lista].map((r) => (
                  <button key={r} type="button" onClick={() => ir(r)}
                    className={`h-8 rounded-full px-3 text-left text-[12.5px] transition-colors sm:rounded-xl ${chave === r ? 'bg-ink font-semibold text-on-ink' : 'bg-chip text-soft hover:text-fg sm:bg-transparent sm:hover:bg-chip'}`}>
                    {ROTULO_PERIODO[r]}
                  </button>
                ))}
              </div>

              {/* calendário */}
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex items-center justify-between">
                  <button type="button" onClick={() => mudarMes(-1)} className="grid size-8 place-items-center rounded-full text-soft hover:bg-chip hover:text-fg" aria-label="Mês anterior"><ChevronLeft size={17} /></button>
                  <p className="text-[13.5px] font-semibold capitalize">{MESES[mes.m - 1]} <span className="num text-soft">{mes.y}</span></p>
                  <button type="button" onClick={() => mudarMes(1)} className="grid size-8 place-items-center rounded-full text-soft hover:bg-chip hover:text-fg" aria-label="Próximo mês"><ChevronRight size={17} /></button>
                </div>
                <div className="grid grid-cols-7 text-center text-[11px] font-medium text-faint">
                  {DIAS.map((d, i) => <span key={i} className="py-1">{d}</span>)}
                </div>
                <div className="flex flex-col gap-0.5" onMouseLeave={() => setSobre(null)}>
                  {semanasDoMes(mes.y, mes.m).map((sem, i) => (
                    <div key={i} className="grid grid-cols-7">
                      {sem.map((d, j) => {
                        if (!d) return <span key={j} />
                        const dentro = !!fx0 && !!fx1 && d >= fx0 && d <= fx1
                        const ponta = d === fx0 || d === fx1
                        return (
                          <button key={j} type="button" onClick={() => clicarDia(d)} onMouseEnter={() => setSobre(d)}
                            className={`num relative h-9 text-[13px] transition-colors ${dentro ? 'bg-primary-soft' : ''} ${d === fx0 ? 'rounded-l-full' : ''} ${d === fx1 ? 'rounded-r-full' : ''}`}>
                            <span className={`mx-auto grid size-9 place-items-center rounded-full ${
                              ponta && fx0 ? 'bg-primary font-semibold text-white' : d === hoje ? 'font-semibold text-primary' : 'hover:bg-chip'}`}>
                              {Number(d.slice(8, 10))}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11.5px] text-faint">
                  {inicioSel ? <>Início <b className="num text-fg">{rotuloIntervalo(inicioSel, inicioSel)}</b> · agora clique no último dia</> : 'Clique no primeiro e no último dia (o mesmo dia duas vezes = um dia só).'}
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
