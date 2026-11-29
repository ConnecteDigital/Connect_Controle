// Aparece na hora em qualquer troca de tela enquanto os dados carregam.
export default function Carregando() {
  return (
    <div className="flex animate-pulse flex-col gap-4" aria-busy="true" aria-label="Carregando">
      <div className="h-7 w-48 rounded-md bg-[var(--border)]" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-xl bg-[var(--border)]/60" />)}
      </div>
      <div className="h-80 rounded-xl bg-[var(--border)]/50" />
    </div>
  )
}
