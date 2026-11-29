import type { StatusChamado } from '@/lib/types'
import { STATUS } from '@/lib/domain/status'

const TOM: Record<string, string> = {
  neutro: 'bg-zinc-100 text-zinc-700',
  info: 'bg-blue-100 text-blue-800',
  alerta: 'bg-amber-100 text-amber-800',
  progresso: 'bg-violet-100 text-violet-800',
  sucesso: 'bg-emerald-100 text-emerald-800',
  roxo: 'bg-fuchsia-100 text-fuchsia-800',
  perigo: 'bg-red-100 text-red-700',
}

export function StatusBadge({ status }: { status: StatusChamado }) {
  const s = STATUS.find((x) => x.valor === status)!
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${TOM[s.tom]}`}>{s.label}</span>
}

export const inputCls =
  'w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/20'

export const btnPrimario =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-black hover:bg-[var(--primary-dark)] hover:text-white disabled:opacity-50'

export const btnSecundario =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium hover:border-[var(--foreground-soft)] disabled:opacity-50'

export function Campo({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 text-xs font-medium text-[var(--foreground-soft)] ${className}`}>
      {label}
      {children}
    </label>
  )
}

export function Card({ titulo, children, acao, className = '' }: { titulo?: string; children: React.ReactNode; acao?: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 ${className}`}>
      {(titulo || acao) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {titulo && <h2 className="text-sm font-semibold">{titulo}</h2>}
          {acao}
        </div>
      )}
      {children}
    </section>
  )
}
