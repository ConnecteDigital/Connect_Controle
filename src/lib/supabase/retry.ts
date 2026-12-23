/**
 * fetch do Supabase com nova tentativa para falhas passageiras (rede caiu,
 * 502/503/504 do gateway). Só repete o que é leitura: GET/HEAD e as funções
 * (rpc) que só consultam — nunca algo que grava, para não lançar duas vezes.
 */
const RPC_LEITURA = new Set([
  'buscar_clientes', 'buscar_por_telefone', 'comissoes', 'contar_clientes', 'listar_clientes',
  'os_publica', 'ranking', 'recebimentos_os', 'recebimentos_os_por_os', 'resumo_financeiro', 'resumo_pracas', 'usuarios_da_empresa',
  'faturado_por_dia', 'relatorio_grupos', 'resumo_zonas',
])
const STATUS_PASSAGEIRO = new Set([502, 503, 504, 520, 521, 522, 523, 524])
const ESPERAS = [250, 700]

function podeRepetir(url: string, metodo: string): boolean {
  if (url.includes('/auth/v1/')) return false // renovação de sessão nunca repete (token de uso único)
  if (metodo === 'GET' || metodo === 'HEAD') return true
  const m = url.match(/\/rest\/v1\/rpc\/([a-z_]+)/)
  return !!m && RPC_LEITURA.has(m[1])
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

export const fetchComRetry: typeof fetch = async (entrada, init) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  const metodo = (init?.method ?? (entrada instanceof Request ? entrada.method : 'GET')).toUpperCase()
  if (!podeRepetir(url, metodo)) return fetch(entrada, init)

  for (let tentativa = 0; ; tentativa++) {
    const ultima = tentativa >= ESPERAS.length
    try {
      const r = await fetch(entrada, init)
      if (ultima || !STATUS_PASSAGEIRO.has(r.status)) return r
    } catch (e) {
      if (ultima || init?.signal?.aborted) throw e
    }
    await espera(ESPERAS[tentativa])
  }
}
