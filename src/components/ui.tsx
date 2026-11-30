import type { CSSProperties, ReactNode } from 'react'
import type { StatusChamado } from '@/lib/types'
import { STATUS_LABEL } from '@/lib/domain/status'

/* =====================================================================
   Primitivos da identidade aprovada. Regras:
   - "Folha": superfície branca, raio 26, sombra suave, sem borda dura.
   - Controles em pílula (raio cheio). Um único botão laranja por tela.
   - "Tinta" (bg-ink): pílula ativa, destaques escuros.
   - Títulos e números grandes em font-display.
   ===================================================================== */

const btnBase =
  'inline-flex items-center justify-center gap-1.5 rounded-full font-semibold whitespace-nowrap transition-[background,color,box-shadow,transform] duration-150 active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none select-none'

export const btn = {
  /** ação principal: laranja, texto escuro (contraste AA) */
  primario: `${btnBase} bg-primary text-on-primary shadow-[0_8px_18px_-8px_rgba(249,115,22,.7)] hover:bg-primary-dark px-4 h-10 text-[13.5px]`,
  /** ação secundária: folha com contorno suave */
  secundario: `${btnBase} bg-surface text-fg shadow-[0_0_0_1px_var(--border)] hover:shadow-[0_0_0_1px_var(--border-strong)] hover:bg-hover px-4 h-10 text-[13.5px]`,
  /** escura (tinta) */
  tinta: `${btnBase} bg-ink text-on-ink hover:opacity-90 px-4 h-10 text-[13.5px]`,
  fantasma: `${btnBase} text-soft hover:text-fg hover:bg-chip px-3 h-9 text-[13px]`,
  perigo: `${btnBase} text-negative bg-[color-mix(in_srgb,var(--negative)_9%,transparent)] hover:bg-[color-mix(in_srgb,var(--negative)_15%,transparent)] px-4 h-10 text-[13.5px]`,
  icone: `${btnBase} size-9 text-soft bg-chip hover:text-fg`,
  pequeno: 'h-8 px-3 text-[12.5px]',
  grande: 'h-11 px-5 text-[14px]',
}

/** @deprecated use btn.primario */
export const btnPrimario = btn.primario
/** @deprecated use btn.secundario */
export const btnSecundario = btn.secundario

export const inputCls =
  'w-full h-10 rounded-xl bg-chip px-3.5 text-[13.5px] text-fg placeholder:text-faint outline-none border border-transparent transition-[border,background,box-shadow] focus:bg-surface focus:border-primary focus:shadow-[0_0_0_4px_var(--primary-soft)]'

export const textareaCls = inputCls.replace('h-10', 'min-h-[72px] py-2.5 leading-snug')

/* ------------------------------------------------------------------ */

export function StatusPill({ status, className = '' }: { status: StatusChamado; className?: string }) {
  return (
    <span className={`pill ${className}`} style={{ '--st': `var(--st-${status})` } as CSSProperties}>
      {STATUS_LABEL[status]}
    </span>
  )
}
/** @deprecated use StatusPill */
export const StatusBadge = StatusPill

export function Ponto({ cor, className = '' }: { cor: string | null | undefined; className?: string }) {
  return <span className={`inline-block size-2 shrink-0 rounded-full ${className}`} style={{ background: cor ?? 'var(--foreground-faint)' }} />
}

/** Iniciais num quadrado arredondado tingido (cliente, técnico). */
export function Iniciais({ nome, cor, className = '' }: { nome: string | null | undefined; cor?: string; className?: string }) {
  const ini = (nome ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-xl font-display text-[12px] font-semibold ${className}`}
      style={{ color: cor ?? 'var(--foreground-soft)', background: `color-mix(in srgb, ${cor ?? 'var(--foreground-soft)'} 12%, transparent)` }}>
      {ini}
    </span>
  )
}

export function Campo({ label, children, className = '', dica }: { label: string; children: ReactNode; className?: string; dica?: ReactNode }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <span className="text-[12px] font-medium text-soft">{label}</span>
      {children}
      {dica && <span className="text-[11.5px] text-faint">{dica}</span>}
    </label>
  )
}

/** Folha: a superfície principal (raio 26, sombra suave). */
export function Folha({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-[26px] bg-surface shadow-sombra ${className}`}>{children}</section>
}

export function Card({ titulo, children, acao, className = '', sub, padding = true }: {
  titulo?: ReactNode; children: ReactNode; acao?: ReactNode; className?: string; sub?: ReactNode; padding?: boolean
}) {
  return (
    <section className={`rounded-[26px] bg-surface shadow-sombra ${padding ? 'p-5 sm:p-6' : ''} ${className}`}>
      {(titulo || acao) && (
        <header className={`flex items-start justify-between gap-3 ${padding ? 'mb-4' : 'px-5 pt-5 sm:px-6 mb-3'}`}>
          <div className="min-w-0">
            {titulo && <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">{titulo}</h2>}
            {sub && <p className="mt-0.5 text-[12.5px] text-faint">{sub}</p>}
          </div>
          {acao}
        </header>
      )}
      {children}
    </section>
  )
}

/** Cabeçalho grande (estilo da tela inicial). */
export function Cabecalho({ titulo, sub, acoes, voltar }: { titulo: ReactNode; sub?: ReactNode; acoes?: ReactNode; voltar?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {voltar && <div className="mb-1.5 text-[12.5px] text-soft">{voltar}</div>}
        <h1 className="font-display text-[28px] font-bold leading-[1.05] tracking-[-0.035em] sm:text-[32px]">{titulo}</h1>
        {sub && <p className="mt-1.5 text-[13.5px] text-soft">{sub}</p>}
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </div>
  )
}

/** Cartão de número (KPI). `destaque` = cartão escuro com número laranja. */
export function Kpi({ label, valor, detalhe, destaque, tomDetalhe, className = '' }: {
  label: string; valor: ReactNode; detalhe?: ReactNode; destaque?: boolean; tomDetalhe?: 'positivo' | 'neutro'; className?: string
}) {
  return (
    <div className={`min-w-0 rounded-3xl px-5 py-4 ${destaque ? 'bg-ink text-on-ink' : 'bg-surface shadow-sombra'} ${className}`}>
      <p className={`text-[12.5px] ${destaque ? 'text-ink-soft' : 'text-soft'}`}>{label}</p>
      <p className={`num mt-0.5 truncate font-display text-[28px] font-bold leading-tight tracking-[-0.035em] ${destaque ? 'text-primary' : ''}`}>{valor}</p>
      {detalhe && <p className={`mt-0.5 truncate text-[12px] ${destaque ? 'text-ink-soft' : tomDetalhe === 'positivo' ? 'text-positive' : 'text-soft'}`}>{detalhe}</p>}
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-md bg-current/10 px-1 font-sans text-[10.5px] font-semibold opacity-70">
      {children}
    </kbd>
  )
}

export function Vazio({ titulo, children, acao }: { titulo: string; children?: ReactNode; acao?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 px-6 py-16 text-center">
      <p className="font-display text-[16px] font-semibold">{titulo}</p>
      {children && <div className="max-w-sm text-[13px] text-soft">{children}</div>}
      {acao && <div className="mt-3">{acao}</div>}
    </div>
  )
}

/** Controle segmentado em pílula (período, abas). Itens são links ou botões. */
export function Segmentado({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`inline-flex rounded-full bg-chip p-[3px] ${className}`}>{children}</div>
}
export const segItem = (ativo: boolean) =>
  `flex h-8 items-center whitespace-nowrap rounded-full px-3.5 text-[12.5px] transition-colors ${ativo ? 'bg-surface font-semibold text-fg shadow-[0_1px_2px_rgba(0,0,0,.08)]' : 'text-soft hover:text-fg'}`

/** Chip de filtro com contagem. */
export const chipFiltro = (ativo: boolean) =>
  `inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] transition-colors ${ativo ? 'bg-ink font-semibold text-on-ink' : 'bg-chip text-soft hover:text-fg'}`

/** Rótulo de seção em caixa alta (ex.: "HOJE · 5"). */
export function Rotulo({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`font-display text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint ${className}`}>{children}</p>
}
