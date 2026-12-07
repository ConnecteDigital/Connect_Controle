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

/** Item da busca por endereço do ViaCEP (/ws/UF/Cidade/Rua/json). */
export interface ItemViaCep {
  cep: string
  logradouro: string
  complemento: string
  bairro: string
  localidade: string
  uf: string
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
const TIPOS = /^(rua|r|avenida|av|travessa|tv|estrada|estr|rodovia|rod|alameda|al|praca|pc|largo|ladeira|beco|via|viela|servidao|caminho|vila|loteamento)\b\s*/

/** "Rua Barata Ribeiro" → "barata ribeiro" (sem o tipo, para comparar). */
export function nomeDaRua(rua: string): string {
  return norm(rua).replace(TIPOS, '').trim()
}

/** O número cabe na faixa do complemento? ("até 245 - lado ímpar", "de 208 a 570 - lado par", "de 573 ao fim"). */
export function numeroNaFaixa(complemento: string, numero: number): boolean | null {
  const c = norm(complemento)
  if (!c) return true // CEP vale para a rua toda
  if (/^\d+$/.test(c)) return Number(c) === numero ? true : false // CEP de um prédio só
  let ok: boolean | null = null
  const ate = c.match(/^ate (\d+)/)
  const de = c.match(/^de (\d+) (?:a|ao) (\d+|fim)/)
  if (ate) ok = numero <= Number(ate[1])
  else if (de) ok = numero >= Number(de[1]) && (de[2] === 'fim' || numero <= Number(de[2]))
  if (ok === null) return null // formato que não sei ler
  if (/lado par/.test(c)) ok = ok && numero % 2 === 0
  if (/lado impar/.test(c)) ok = ok && numero % 2 === 1
  return ok
}

/**
 * Escolhe o CEP de um endereço entre os resultados do ViaCEP.
 * Só devolve quando não há dúvida (um CEP só sobra).
 */
export function escolheCep(itens: ItemViaCep[], e: { logradouro: string; numero?: string | null; bairro?: string | null }): string | null {
  if (!itens.length) return null
  // cidade de CEP único: o ViaCEP devolve um item sem rua
  if (itens.length === 1 && !itens[0].logradouro) return itens[0].cep
  const rua = nomeDaRua(e.logradouro)
  let cand = itens.filter((i) => i.logradouro && nomeDaRua(i.logradouro) === rua)
  if (!cand.length) cand = itens.filter((i) => i.logradouro && (nomeDaRua(i.logradouro).includes(rua) || rua.includes(nomeDaRua(i.logradouro))))
  if (e.bairro) {
    const b = norm(e.bairro)
    const noBairro = cand.filter((i) => norm(i.bairro) === b || norm(i.bairro).includes(b) || b.includes(norm(i.bairro)))
    if (noBairro.length) cand = noBairro
  }
  const n = Number(e.numero?.match(/\d+/)?.[0] ?? NaN)
  if (cand.length > 1 && Number.isFinite(n)) {
    const naFaixa = cand.filter((i) => numeroNaFaixa(i.complemento, n) === true && !/^\d+$/.test(norm(i.complemento)))
    const predio = cand.filter((i) => /^\d+$/.test(norm(i.complemento)) && numeroNaFaixa(i.complemento, n))
    cand = naFaixa.length ? naFaixa : predio
  } else if (cand.length > 1) {
    cand = cand.filter((i) => !/^\d+$/.test(norm(i.complemento)))
  }
  const ceps = [...new Set(cand.map((i) => i.cep))]
  return ceps.length === 1 ? ceps[0] : null
}

/** Endereço → CEP pelo ViaCEP (rua + cidade + UF; número e bairro desempatam). */
export async function cepPorEndereco(
  e: { logradouro: string; numero?: string | null; bairro?: string | null; cidade: string; uf: string },
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  const uf = e.uf.trim().toUpperCase()
  const rua = nomeDaRua(e.logradouro)
  if (!/^[A-Z]{2}$/.test(uf) || rua.length < 3 || e.cidade.trim().length < 3) return null
  try {
    const url = `https://viacep.com.br/ws/${uf}/${encodeURIComponent(e.cidade.trim())}/${encodeURIComponent(rua)}/json/`
    const r = await fetcher(url, { cache: 'force-cache', signal: AbortSignal.timeout(5000) })
    if (!r.ok) return null
    const j = await r.json()
    return Array.isArray(j) ? escolheCep(j as ItemViaCep[], e) : null
  } catch {
    return null
  }
}
