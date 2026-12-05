/**
 * Quem emite todas as ordens de serviço: a SOS, igual ao PDF que a empresa
 * já usa (Ordem de Serviço Nº 000843). Vale para todas as praças e marcas —
 * o que muda de uma OS para outra é só a filial no "Fornecedor".
 */
export const EMISSOR_OS = {
  razao: 'Desentupidora e Dedetizadora Service',
  endereco: 'Rua Rosevaldo de abreu ribeiro 5-36',
  cnpj: '49.573.820/0001-61',
  telefones: '(14) 99657-7841, (14) 4141-7841',
  email: 'jautec@live.com',
  site: 'www.desentupidorasos.com',
  logo: '/logos/sos.png',
  /** assinatura da empresa, tirada do PDF antigo (Ordem 000843) */
  assinatura: '/logos/assinatura-sos.png',
  parceiras: 'Desentope Rapido - Desentope 24 Horas - Desentupidora Preço bom',
} as const

/** Cidade da filial como sai no PDF (a praça "Interior de SP" é a filial de Bauru). */
const CIDADE_FILIAL: Record<string, string> = {
  'interior de sp': 'Bauru',
}

/** "Interior de SP" + "SP" → "FILIAL - BAURU/SP Empresas Parceiras: …" */
export function textoFornecedor(praca: string | null | undefined, uf: string | null | undefined, zona?: string | null): string {
  const cidade = praca ? CIDADE_FILIAL[praca.trim().toLowerCase()] ?? praca.trim() : ''
  // Rio: a zona do chamado junto da cidade ("RIO DE JANEIRO - ZONA NORTE")
  const nome = [cidade, zona?.trim()].filter(Boolean).join(' - ')
  const filial = [nome.toUpperCase(), uf?.trim().toUpperCase()].filter(Boolean).join('/')
  return `${filial ? `FILIAL - ${filial} ` : ''}Empresas Parceiras: ${EMISSOR_OS.parceiras}`
}

/**
 * "90 dias" + execução em 04/12/2026 → "90 dias a contar da data do serviço, até 04/03/2027".
 * Texto livre que não seja prazo (ex.: "sem garantia") sai como foi escrito.
 */
export function textoGarantia(garantia: string | null | undefined, dataExecucao: string | null | undefined): string | null {
  const g = garantia?.trim()
  if (!g) return null
  const m = g.match(/^(\d{1,4})\s*(dias?|m[eê]s(?:es)?|anos?)\b/i)
  if (!m || !dataExecucao) return g
  const n = Number(m[1])
  const unidade = m[2].toLowerCase()
  const [y, mo, d] = dataExecucao.slice(0, 10).split('-').map(Number)
  const fim = unidade.startsWith('dia') ? new Date(Date.UTC(y, mo - 1, d + n))
    : unidade.startsWith('m') ? new Date(Date.UTC(y, mo - 1 + n, d))
    : new Date(Date.UTC(y + n, mo - 1, d))
  const ate = `${String(fim.getUTCDate()).padStart(2, '0')}/${String(fim.getUTCMonth() + 1).padStart(2, '0')}/${fim.getUTCFullYear()}`
  const prazo = unidade.startsWith('dia') ? `${n} ${n === 1 ? 'dia' : 'dias'}` : unidade.startsWith('m') ? `${n} ${n === 1 ? 'mês' : 'meses'}` : `${n} ${n === 1 ? 'ano' : 'anos'}`
  return `${prazo} a contar da data do serviço, até ${ate}`
}
