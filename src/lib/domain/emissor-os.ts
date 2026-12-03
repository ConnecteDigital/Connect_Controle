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
