import type { CSSProperties, ReactNode } from 'react'
import type { StatusChamado } from '@/lib/types'
import { STATUS_LABEL } from '@/lib/domain/status'

/* ------------------------------------------------------------------ */
/* Classes base (usadas como string para funcionar em <a>, <button>,   */
/* <Link> e em client/server components)                               */
/* ------------------------------------------------------------------ */

const btnBase =
  'inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold whitespace-nowrap transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none select-none'

export const btn = {
  primario: `${btnBase} bg-primary text-on-primary hover:bg-primary-dark hover:text-white px-3.5 h-9 text-[13px]`,
  secundario: `${btnBase} bg-surface text-fg border border-line hover:border-primary hover:text-primary-ink px-3 h-9 text-[13px]`,
  fantasma: `${btnBase} text-soft hover:text-fg hover:bg-hover px-2.5 h-8 text-[13px]`,
  perigo: `${btnBase} text-negative border border-[color-mix(in_srgb,var(--negative)_40%,transparent)] hover:bg-[color-mix(in_srgb,var(--negative)_10%,transparent)] px-3 h-9 text-[13px]`,
  icone: `${btnBase} size-8 text-soft hover:text-fg hover:bg-hover`,
  grande: 'h-11 text-sm px-5',
}

/** @deprecated use btn.primario */
export const btnPrimario = btn.primario
/** @deprecated use btn.secundario */
export const btnSecundario = btn.secundario

export const inputCls =
  'w-full h-9 rounded-lg border border-line bg-surface-2 px-3 text-[13.5px] text-fg placeholder:text-faint outline-none transition-colors focus:border-primary focus:bg-surface focus:ring-[3px] focus:ring-primary/15'

export const textareaCls = inputCls.replace('h-9', 'min-h-[64px] py-2 leading-snug')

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

/** Ponto colorido (marca, status). */
export function Ponto({ cor, className = '' }: { cor: string | null | undefined; className?: string }) {
  return <span className={`inline-block size-2 shrink-0 rounded-full ${className}`} style={{ background: cor ?? 'var(--foreground-faint)' }} />
}

export function Campo({ label, children, className = '', dica }: { label: string; children: ReactNode; className?: string; dica?: ReactNode }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <span className="text-[12px] font-semibold text-soft">{label}</span>
      {children}
      {dica && <span className="text-[11.5px] text-faint">{dica}</span>}
    </label>
  )
}

export function Card({ titulo, children, acao, className = '', sub, padding = true }: {
  titulo?: ReactNode; children: ReactNode; acao?: ReactNode; className?: string; sub?: ReactNode; padding?: boolean
}) {
  return (
    <section className={`rounded-xl border border-line bg-surface ${padding ? 'p-4 sm:p-5' : ''} ${className}`}>
      {(titulo || acao) && (
        <header className={`flex items-start justify-between gap-3 ${padding ? 'mb-3' : 'px-4 pt-4 sm:px-5 mb-2'}`}>
          <div className="min-w-0">
            {titulo && <h2 className="text-[14px] font-semibold tracking-[-0.005em]">{titulo}</h2>}
            {sub && <p className="mt-0.5 text-[12.5px] text-soft">{sub}</p>}
          </div>
          {acao}
        </header>
      )}
      {children}
    </section>
  )
}

/** Cabeçalho de página: título, subtítulo e ações à direita. */
export function Cabecalho({ titulo, sub, acoes, voltar }: { titulo: ReactNode; sub?: ReactNode; acoes?: ReactNode; voltar?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {voltar && <div className="mb-1 text-[12.5px] text-soft">{voltar}</div>}
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em]">{titulo}</h1>
        {sub && <p className="mt-1 text-[13px] text-soft">{sub}</p>}
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </div>
  )
}

/** KPI no estilo do Connect Financeiro 1: rótulo pequeno, número forte. */
export function Kpi({ label, valor, detalhe, destaque }: { label: string; valor: ReactNode; detalhe?: ReactNode; destaque?: boolean }) {
  return (
    <div className={`rounded-xl border bg-surface px-4 py-3.5 ${destaque ? 'border-primary/40' : 'border-line'}`}>
      <p className="text-[12px] text-soft">{label}</p>
      <p className="num mt-0.5 text-[22px] font-bold leading-tight tracking-[-0.02em]">{valor}</p>
      {detalhe && <p className="mt-0.5 text-[11.5px] text-faint">{detalhe}</p>}
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-current/20 px-1 font-mono text-[10.5px] font-medium opacity-70">
      {children}
    </kbd>
  )
}

/** Estado vazio que diz o que fazer. */
export function Vazio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 px-6 py-14 text-center">
      <p className="text-[14px] font-semibold">{titulo}</p>
      {children && <div className="max-w-sm text-[13px] text-soft">{children}</div>}
    </div>
  )
}
