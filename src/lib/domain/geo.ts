import { enderecoCompleto } from './romaneio'
export { geoUsavel, linkCoordenada } from './romaneio'

/**
 * Coordenadas do endereço digitado, achadas pelo Google (Geocoding).
 * - exato: achou a casa (rua + número batem)
 * - rua: achou a rua certa na cidade certa, mas não o número
 * - aproximado: só bairro/cidade, ou rua diferente da digitada — não serve
 * - nao_achou
 */
export type PrecisaoGeo = 'exato' | 'rua' | 'aproximado' | 'nao_achou'

export interface GeoChamado {
  chave: string
  lat: number | null
  lng: number | null
  precisao: PrecisaoGeo
  endereco_google?: string | null
}

type EnderecoGeo = { logradouro: string | null; numero_endereco: string | null; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null }

/** O que é mandado ao Google (e serve de "chave": mudou o endereço, procura de novo). */
export function chaveGeo(e: EnderecoGeo): string | null {
  if (!e.logradouro?.trim() || !e.cidade?.trim()) return null
  return enderecoCompleto({ ...e, complemento: null, referencia: null })
}

const sem = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const POR_EXTENSO: Record<string, string> = {
  um: '1', dois: '2', tres: '3', quatro: '4', cinco: '5', seis: '6', sete: '7', oito: '8', nove: '9', dez: '10',
  onze: '11', doze: '12', treze: '13', quatorze: '14', catorze: '14', quinze: '15', dezesseis: '16', dezessete: '17',
  dezoito: '18', dezenove: '19', vinte: '20', trinta: '30', quarenta: '40', cinquenta: '50',
}
const TIPO_RUA = new Set(['rua', 'r', 'av', 'avenida', 'travessa', 'tv', 'trav', 'alameda', 'al', 'estrada', 'est', 'rodovia', 'rod',
  'praca', 'pca', 'largo', 'beco', 'servidao', 'via', 'vila', 'de', 'da', 'do', 'das', 'dos', 'e', 'doutor', 'dr', 'professor', 'prof',
  'presidente', 'pres', 'senador', 'sen', 'general', 'gen', 'coronel', 'cel', 'santa', 'santo', 'sao'])

/** Palavras que identificam a rua: "R. Quinze" e "Rua 15" viram {15}. */
export function palavrasDaRua(nome: string): Set<string> {
  const out = new Set<string>()
  const curtas = new Set<string>()
  for (const p of sem(nome).split(/[^a-z0-9]+/)) {
    if (!p || TIPO_RUA.has(p)) continue
    const n = POR_EXTENSO[p] ?? p
    if (n.length >= 3 || /^\d+$/.test(n)) out.add(n)
    else curtas.add(n)
  }
  // "Rua A", "Rua B1": só sobrou letra
  return out.size ? out : curtas
}

function mesmaRua(digitada: string, google: string): boolean {
  const a = palavrasDaRua(digitada)
  const b = palavrasDaRua(google)
  if (!a.size || !b.size) return false
  let comum = 0
  for (const p of a) if (b.has(p)) comum++
  // a maioria das palavras da menor tem que bater ("Fernando Correa da Costa" ≈ "Fernando Corrêa da Costa")
  return comum >= Math.ceil(Math.min(a.size, b.size) * 0.6)
}

interface ComponenteGoogle { long_name: string; short_name: string; types: string[] }
interface ResultadoGoogle {
  formatted_address?: string
  types?: string[]
  partial_match?: boolean
  address_components?: ComponenteGoogle[]
  geometry?: { location?: { lat: number; lng: number }; location_type?: string }
}

/** Lê a resposta do Geocoding e diz o quanto dá para confiar nela. */
export function avaliaGeocode(json: { status?: string; results?: ResultadoGoogle[] } | null, e: EnderecoGeo, chave: string): GeoChamado {
  const nada: GeoChamado = { chave, lat: null, lng: null, precisao: 'nao_achou', endereco_google: null }
  const r = json?.status === 'OK' ? json.results?.[0] : undefined
  const loc = r?.geometry?.location
  if (!r || !loc) return nada
  const comps = r.address_components ?? []
  const comp = (t: string) => comps.find((c) => c.types.includes(t))
  const base = { chave, lat: loc.lat, lng: loc.lng, endereco_google: r.formatted_address ?? null }

  // cidade tem que bater (senão é outra "Rua 15" em outra cidade)
  const cidades = comps.filter((c) => c.types.includes('administrative_area_level_2') || c.types.includes('locality')).map((c) => sem(c.long_name))
  if (e.cidade && cidades.length && !cidades.includes(sem(e.cidade.trim()))) return { ...base, precisao: 'aproximado' }

  const rota = comp('route')?.long_name
  if (!rota || !e.logradouro || !mesmaRua(e.logradouro, rota)) return { ...base, precisao: 'aproximado' }

  const numDigitado = e.numero_endereco?.match(/\d+/)?.[0]
  const numGoogle = comp('street_number')?.long_name.match(/\d+/)?.[0]
  const tipoLocal = r.geometry?.location_type
  if (numDigitado && numGoogle === numDigitado && (tipoLocal === 'ROOFTOP' || tipoLocal === 'RANGE_INTERPOLATED')) return { ...base, precisao: 'exato' }
  return { ...base, precisao: 'rua' }
}
