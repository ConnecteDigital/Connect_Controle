/**
 * Regras da nota que não dependem de rede: documento do tomador, ISS retido,
 * valores e o texto da descrição a partir da OS.
 */
import { formataDinheiro } from '@/lib/domain/dinheiro'
import type { OsItem, PagamentoLinha } from '@/lib/types'

export const soDigitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

export function cpfValido(v: string): boolean {
  const d = soDigitos(v)
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const dv = (n: number) => {
    let s = 0
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i)
    const r = (s * 10) % 11
    return r === 10 ? 0 : r
  }
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10])
}

export function cnpjValido(v: string): boolean {
  const d = soDigitos(v)
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false
  const dv = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const s = pesos.reduce((acc, p, i) => acc + Number(d[i]) * p, 0)
    const r = s % 11
    return r < 2 ? 0 : 11 - r
  }
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13])
}

export type TipoDoc = 'cpf' | 'cnpj' | 'nenhum' | 'invalido'

export function tipoDoc(v: string | null | undefined): TipoDoc {
  const d = soDigitos(v)
  if (!d) return 'nenhum'
  if (d.length === 11) return cpfValido(d) ? 'cpf' : 'invalido'
  if (d.length === 14) return cnpjValido(d) ? 'cnpj' : 'invalido'
  return 'invalido'
}

export function mascaraDoc(v: string | null | undefined): string {
  const d = soDigitos(v)
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
  return v ?? ''
}

/**
 * ISS retido pelo tomador: só quando é empresa (CNPJ) do município de
 * incidência (Bauru). CNPJ de outra cidade e pessoa física: não retém.
 */
/**
 * Palpite inicial da retenção: empresa (CNPJ) da mesma cidade onde o serviço
 * foi feito retém o ISS. Quem decide de verdade é a prefeitura do serviço (a
 * Sefin recusa com E0657 e a emissão inverte sozinha).
 */
export function issRetido(doc: string | null | undefined, ibgeTomador: string | null | undefined, ibgeServico: string | null | undefined): boolean {
  return tipoDoc(doc) === 'cnpj' && !!soDigitos(ibgeServico) && soDigitos(ibgeTomador) === soDigitos(ibgeServico)
}

export function valoresDaNota(valor: number, retido: boolean, aliquota: number): { valorIss: number; liquido: number } {
  const valorIss = retido ? Math.round(valor * aliquota) / 100 : 0
  return { valorIss, liquido: Math.round((valor - valorIss) * 100) / 100 }
}

const METODO: Record<string, string> = {
  pix: 'Pix', dinheiro: 'dinheiro', cartao_credito: 'cartão de crédito', cartao_debito: 'cartão de débito', boleto: 'boleto',
}

const qtd = (n: number) => (Number.isInteger(n) ? String(n) : String(n).replace('.', ','))

function unidadeExtenso(u: string, n: number): string {
  const x = u.trim().toUpperCase()
  if (x === 'M' || x === 'MT' || x === 'MTS' || x === 'METRO' || x === 'METROS') return n === 1 ? 'metro linear' : 'metros lineares'
  if (x === 'UN' || x === 'UND' || x === 'UNID') return n === 1 ? 'unidade' : 'unidades'
  if (x === 'H' || x === 'HR' || x === 'HORA' || x === 'HORAS') return n === 1 ? 'hora' : 'horas'
  return u.toLowerCase()
}

/** "16/12/2026" */
const dataBr = (iso: string) => iso.split('-').reverse().join('/')

/**
 * Texto da nota no estilo que já usam: o serviço, metragem e preço,
 * desconto, como foi pago e a garantia.
 */
export function descricaoDaOs(os: {
  itens: Pick<OsItem, 'descricao' | 'quantidade' | 'unidade' | 'valor_unitario' | 'total'>[]
  desconto: number
  total: number
  pagamentos: PagamentoLinha[]
  garantia: string | null
}): string {
  const partes: string[] = []
  for (const it of os.itens) {
    let t = it.descricao.trim().replace(/\s+/g, ' ')
    if (!t) continue
    if (!/[.!?]$/.test(t)) t += '.'
    if (it.quantidade > 1 && it.valor_unitario > 0) {
      const un = unidadeExtenso(it.unidade || 'UN', it.quantidade)
      const un1 = unidadeExtenso(it.unidade || 'UN', 1)
      t += ` Valor de ${formataDinheiro(it.valor_unitario)} por ${un1}, foram utilizados ${qtd(it.quantidade)} ${un}, totalizando ${formataDinheiro(it.total)}.`
    }
    partes.push(t)
  }
  if (os.desconto > 0) partes.push(`Desconto de ${formataDinheiro(os.desconto)}.`)
  partes.push(`Valor do serviço: ${formataDinheiro(os.total)}.`)

  const pagos = os.pagamentos.filter((p) => p.valor > 0)
  if (pagos.length) {
    const linhas = pagos.map((p) => {
      const m = METODO[p.metodo] ?? p.metodo
      const parc = p.parcelas && p.parcelas > 1 ? ` em ${p.parcelas}x` : ''
      const venc = p.pendente && p.vencimento ? ` para ${dataBr(p.vencimento)}` : ''
      return `${formataDinheiro(p.valor)} no ${m}${parc}${venc}`.replace(' no Pix', ' via Pix')
    })
    partes.push(`Pagamento: ${linhas.join(', ')}.`)
  }
  const g = os.garantia?.trim()
  if (g) partes.push(`Garantia: ${/^\d+$/.test(g) ? `${g} dias` : g}.`.replace(/\.\.$/, '.'))
  return partes.join(' ')
}
