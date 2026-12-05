import type { SupabaseClient } from '@supabase/supabase-js'
import { avaliaGeocode, chaveGeo, type GeoChamado } from '@/lib/domain/geo'
import type { Chamado } from '@/lib/types'

/** Chave da API do Google (Geocoding), só no servidor. */
function chaveApi(): string | null {
  return process.env.GOOGLE_MAPS_API_KEY?.trim() || null
}

/** Pergunta ao Google as coordenadas do endereço. null = não deu para perguntar agora (tenta de novo depois). */
export async function geocodificar(e: Parameters<typeof chaveGeo>[0], api = chaveApi(), fetcher: typeof fetch = fetch): Promise<GeoChamado | null> {
  const chave = chaveGeo(e)
  if (!chave || !api) return null
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json')
  url.searchParams.set('address', chave)
  url.searchParams.set('components', 'country:BR')
  url.searchParams.set('region', 'br')
  url.searchParams.set('language', 'pt-BR')
  url.searchParams.set('key', api)
  try {
    const r = await fetcher(url, { signal: AbortSignal.timeout(2500), cache: 'no-store' })
    if (!r.ok) return null
    const json = await r.json()
    // chave errada / cota estourada: não grava, tenta de novo depois
    if (json?.status !== 'OK' && json?.status !== 'ZERO_RESULTS') {
      console.error('geocode', json?.status, json?.error_message)
      return null
    }
    return avaliaGeocode(json, e, chave)
  } catch {
    return null
  }
}

/**
 * Coordenadas do chamado: usa o que já foi achado para esse mesmo endereço;
 * se o endereço mudou (ou nunca foi procurado), pergunta ao Google e guarda.
 */
export async function geoDoChamado(sb: SupabaseClient, ch: Chamado): Promise<GeoChamado | null> {
  const chave = chaveGeo(ch)
  if (!chave) return null
  const { data } = await sb.from('chamado_geo').select('chave, lat, lng, precisao, endereco_google').eq('chamado_id', ch.id).maybeSingle()
  const salvo = data as GeoChamado | null
  if (salvo && salvo.chave === chave) return salvo
  const novo = await geocodificar(ch)
  if (!novo) return null
  const { error } = await sb.from('chamado_geo').upsert({ chamado_id: ch.id, ...novo }, { onConflict: 'chamado_id' })
  if (error) console.error('chamado_geo', error.message)
  return novo
}
