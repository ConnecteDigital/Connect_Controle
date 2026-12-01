import { cookies } from 'next/headers'
import type { Contexto } from '@/lib/types'

/**
 * Contexto de trabalho da atendente: praça → site (marca).
 * Guardado em cookie para a tela já abrir onde ela parou. É só filtro de
 * tela — a segurança é por empresa (RLS); ela troca quando quiser.
 */
export const COOKIE_CONTEXTO = 'cc_contexto'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseContexto(valor: string | undefined | null): Contexto | null {
  if (!valor) return null
  const [praca_id, marca_id] = valor.split('.')
  if (!UUID.test(praca_id ?? '') || !UUID.test(marca_id ?? '')) return null
  return { praca_id, marca_id }
}

export function serializaContexto(c: Contexto): string {
  return `${c.praca_id}.${c.marca_id}`
}

export async function lerContexto(): Promise<Contexto | null> {
  const jar = await cookies()
  return parseContexto(jar.get(COOKIE_CONTEXTO)?.value)
}

export async function gravarContexto(c: Contexto): Promise<void> {
  const jar = await cookies()
  jar.set(COOKIE_CONTEXTO, serializaContexto(c), {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 365,
  })
}

/** "Todas as marcas" no seletor do topo (SOS + Rápido juntos nas listas). */
export const COOKIE_MARCAS = 'cc_marcas'

export async function lerTodasMarcas(): Promise<boolean> {
  const jar = await cookies()
  return jar.get(COOKIE_MARCAS)?.value === 'todas'
}

export async function gravarTodasMarcas(todas: boolean): Promise<void> {
  const jar = await cookies()
  if (!todas) { jar.delete(COOKIE_MARCAS); return }
  jar.set(COOKIE_MARCAS, 'todas', {
    path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 24 * 365,
  })
}
