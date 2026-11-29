import { NaoAutorizado } from '@/lib/sessao'

/** Toda server action devolve isso: a tela mostra `erro` num aviso. */
export type Resultado<T = undefined> = { ok: true; data: T } | { ok: false; erro: string }

export async function executa<T>(fn: () => Promise<T>): Promise<Resultado<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (e) {
    if (e instanceof NaoAutorizado) return { ok: false, erro: e.message }
    const msg = e instanceof Error ? e.message : 'Erro inesperado.'
    console.error('[action]', msg)
    return { ok: false, erro: msg }
  }
}
