/* Multas da frota: regras puras (servem no navegador e no servidor). */

export type StatusTermo = 'aguardando' | 'assinado' | 'descontado' | 'cancelado'

export function statusTermo(t: { cancelado_em: string | null; descontado_em: string | null; assinado_em: string | null }): StatusTermo {
  return t.cancelado_em ? 'cancelado' : t.descontado_em ? 'descontado' : t.assinado_em ? 'assinado' : 'aguardando'
}

/** "abc-1d23" → "ABC1D23" */
export const normalizaPlaca = (p: string) => p.toUpperCase().replace(/[^A-Z0-9]/g, '')
/** "ABC1D23" → "ABC-1D23" */
export const formataPlaca = (p: string) => (p.length === 7 ? `${p.slice(0, 3)}-${p.slice(3)}` : p)
export const placaValida = (p: string) => /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(normalizaPlaca(p))

/** dígitos verificadores do CPF (o banco confere de novo) */
export function cpfValido(v: string): boolean {
  const d = v.replace(/\D/g, '')
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const dv = (len: number) => {
    let s = 0
    for (let i = 0; i < len; i++) s += Number(d[i]) * (len + 1 - i)
    const r = (s * 10) % 11
    return r === 10 ? 0 : r
  }
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10])
}

/** "12345678909" → "123.456.789-09" (vai formando enquanto digita) */
export function mascaraCpf(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 11)
  return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2')
}

/* ------------------------------------------------------------------ link */

export function linkTermo(token: string, origem?: string): string {
  const base = origem ?? (typeof window !== 'undefined' ? window.location.origin : '')
  return `${base.replace(/\/$/, '')}/assinar/multa/${encodeURIComponent(token)}`
}

export function textoWhatsappTermo(nome: string, numero: number, total: string, link: string): string {
  return [
    `Olá, ${nome.split(' ')[0]}! Tudo bem?`,
    `Segue o termo Nº ${String(numero).padStart(5, '0')} da(s) multa(s) da viatura (não indicação de condutor), no valor de ${total}.`,
    'Confira os detalhes e assine pelo link abaixo:',
    link,
    'Qualquer dúvida, me chama aqui.',
  ].join('\n')
}
