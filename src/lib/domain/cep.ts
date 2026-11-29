/** Consulta de CEP no ViaCEP (público, sem chave). */
export interface EnderecoCep {
  cep: string
  logradouro: string
  bairro: string
  cidade: string
  uf: string
}

export function limpaCep(cep: string): string {
  return cep.replace(/\D/g, '').slice(0, 8)
}

export function mascaraCep(cep: string): string {
  const d = limpaCep(cep)
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

export async function buscaCep(cep: string, fetcher: typeof fetch = fetch): Promise<EnderecoCep | null> {
  const d = limpaCep(cep)
  if (d.length !== 8) return null
  try {
    const r = await fetcher(`https://viacep.com.br/ws/${d}/json/`, { cache: 'force-cache' })
    if (!r.ok) return null
    const j = await r.json()
    if (j.erro) return null
    return { cep: mascaraCep(d), logradouro: j.logradouro ?? '', bairro: j.bairro ?? '', cidade: j.localidade ?? '', uf: j.uf ?? '' }
  } catch {
    return null
  }
}

/** Sugere a praça pela cidade do CEP (pracas.cidades). */
export function pracaDaCidade<T extends { id: string; cidades: string[] }>(pracas: T[], cidade: string): T | null {
  const n = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase().trim()
  const alvo = n(cidade)
  return pracas.find((p) => p.cidades.some((c) => n(c) === alvo)) ?? null
}
