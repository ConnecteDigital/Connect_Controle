import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchComRetry } from './retry'

const resp = (status: number) => new Response('{}', { status })

describe('fetchComRetry', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('repete leitura que deu 503 e devolve a resposta boa', async () => {
    const f = vi.fn().mockResolvedValueOnce(resp(503)).mockResolvedValueOnce(resp(200))
    vi.stubGlobal('fetch', f)
    const r = await fetchComRetry('https://x.supabase.co/rest/v1/chamados?select=*')
    expect(r.status).toBe(200)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('repete rpc de leitura quando a rede cai', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(resp(200))
    vi.stubGlobal('fetch', f)
    const r = await fetchComRetry('https://x.supabase.co/rest/v1/rpc/resumo_pracas', { method: 'POST', body: '{}' })
    expect(r.status).toBe(200)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('nunca repete gravação nem renovação de sessão', async () => {
    const f = vi.fn().mockResolvedValue(resp(503))
    vi.stubGlobal('fetch', f)
    await fetchComRetry('https://x.supabase.co/rest/v1/rpc/criar_chamado', { method: 'POST', body: '{}' })
    await fetchComRetry('https://x.supabase.co/rest/v1/chamados', { method: 'PATCH', body: '{}' })
    await fetchComRetry('https://x.supabase.co/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: '{}' })
    expect(f).toHaveBeenCalledTimes(3)
  })

  it('desiste depois de 3 tentativas', async () => {
    const f = vi.fn().mockResolvedValue(resp(502))
    vi.stubGlobal('fetch', f)
    const r = await fetchComRetry('https://x.supabase.co/rest/v1/os?select=*')
    expect(r.status).toBe(502)
    expect(f).toHaveBeenCalledTimes(3)
  })

  it('erro de verdade (400/500) não repete', async () => {
    const f = vi.fn().mockResolvedValue(resp(400))
    vi.stubGlobal('fetch', f)
    await fetchComRetry('https://x.supabase.co/rest/v1/os?select=*')
    expect(f).toHaveBeenCalledTimes(1)
  })
})
