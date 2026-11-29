// Aparece na hora em qualquer troca de tela enquanto os dados carregam.
const bloco = 'rounded-md'

export default function Carregando() {
  return (
    <div className="flex animate-pulse flex-col" aria-busy="true" aria-label="Carregando">
      {/* cabeçalho da página */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-2">
          <div className={`${bloco} bg-line/60 h-6 w-44`} />
          <div className={`${bloco} bg-line/60 h-3.5 w-64 max-w-[70vw]`} />
        </div>
        <div className={`${bloco} bg-line/60 h-8 w-full rounded-lg sm:w-72`} />
      </div>

      <div className="flex flex-col gap-6">
        {/* KPIs */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex h-[86px] flex-col gap-2 rounded-xl border border-line bg-surface px-4 py-3.5">
              <div className={`${bloco} bg-line/60 h-3 w-16`} />
              <div className={`${bloco} bg-line/60 h-5 w-24`} />
              <div className={`${bloco} h-2.5 w-20 bg-line/40`} />
            </div>
          ))}
        </div>

        {/* card grande */}
        <div className="rounded-xl border border-line bg-surface p-4 sm:p-5">
          <div className={`${bloco} bg-line/60 h-4 w-36`} />
          <div className={`${bloco} mt-2 h-3 w-52 bg-line/40`} />
          <div className="mt-5 flex flex-col gap-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-3 border-t border-line pt-3">
                <div className={`${bloco} bg-line/60 h-3.5 w-14`} />
                <div className={`${bloco} bg-line/60 h-3.5 flex-1`} />
                <div className={`${bloco} bg-line/60 hidden h-3.5 w-24 sm:block`} />
                <div className={`${bloco} bg-line/60 h-3.5 w-16`} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
