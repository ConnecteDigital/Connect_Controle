/** Zonas do Rio (Sul, Norte, Oeste, Baixada): nome curto e cor fixa por zona. */
const CORES_ZONA = ['#2563eb', '#16a34a', '#ea580c', '#9333ea', '#0891b2', '#db2777']

export interface ZonaCurta { id: string; nome: string; cor: string }

/** Zonas de uma praça, na ordem do cadastro, com nome curto ("Zona Sul" → "Sul") e cor. */
export function zonasDaPraca(regioes: { id: string; nome: string; praca_id: string }[], pracaId: string | null): ZonaCurta[] {
  return regioes.filter((r) => r.praca_id === pracaId)
    .map((r, i) => ({ id: r.id, nome: r.nome.replace(/^Zona /, ''), cor: CORES_ZONA[i % CORES_ZONA.length] }))
}

/** A zona de um chamado (com a cor da praça dele), ou null. */
export function zonaDe(regioes: { id: string; nome: string; praca_id: string }[], regiaoId: string | null | undefined): ZonaCurta | null {
  const r = regioes.find((x) => x.id === regiaoId)
  return r ? zonasDaPraca(regioes, r.praca_id).find((z) => z.id === r.id) ?? null : null
}
