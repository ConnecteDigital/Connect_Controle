/** Cor e nome curto de cada base (praça), para distinguir na lista "Todas as bases". */
const CORES = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#db2777', '#ca8a04', '#4f46e5', '#0d9488']
const FIXAS: Record<string, string> = { 'rio de janeiro': '#2563eb', 'espírito santo': '#dc2626', 'vila velha': '#dc2626' }
const CURTOS: Record<string, string> = {
  'rio de janeiro': 'Rio', 'espírito santo': 'ES', 'vila velha': 'ES', 'interior de sp': 'Bauru', 'juiz de fora': 'JF', 'joão pessoa': 'JP',
}

export interface BaseCurta { id: string; nome: string; curto: string; cor: string }

export function basesComCor(pracas: { id: string; nome: string }[]): BaseCurta[] {
  const usadas = new Set(Object.values(FIXAS))
  const livres = CORES.filter((c) => !usadas.has(c))
  let i = 0
  return pracas.map((p) => {
    const k = p.nome.trim().toLowerCase()
    return { id: p.id, nome: p.nome, curto: CURTOS[k] ?? p.nome, cor: FIXAS[k] ?? livres[i++ % livres.length] }
  })
}
