// Aparece na hora em qualquer troca de tela enquanto os dados carregam.
const barra = 'rounded-full bg-chip'

export default function Carregando() {
  return (
    <div className="flex animate-pulse flex-col gap-3.5" aria-busy="true" aria-label="Carregando">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={`flex h-[92px] flex-col justify-center gap-2.5 rounded-3xl px-5 ${i === 4 ? 'bg-ink' : 'bg-surface shadow-sombra'}`}>
            <div className={`${barra} h-3 w-20 ${i === 4 ? 'opacity-30' : ''}`} />
            <div className={`${barra} h-6 w-28 ${i === 4 ? 'opacity-30' : ''}`} />
          </div>
        ))}
      </div>
      <section className="rounded-[26px] bg-surface p-6 shadow-sombra">
        <div className={`${barra} h-7 w-44`} />
        <div className={`${barra} mt-2.5 h-3 w-64 max-w-[70vw]`} />
        <div className="mt-5 flex gap-1.5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className={`${barra} h-8 w-20`} />)}</div>
        <div className="mt-5 flex flex-col gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-3.5">
              <div className={`${barra} h-3.5 w-11`} />
              <div className="size-9 rounded-xl bg-chip" />
              <div className="flex flex-1 flex-col gap-1.5"><div className={`${barra} h-3.5 w-1/3`} /><div className={`${barra} h-3 w-1/4`} /></div>
              <div className={`${barra} h-6 w-20`} />
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
