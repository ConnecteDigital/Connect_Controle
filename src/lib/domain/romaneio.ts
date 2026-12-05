import { preencheModelo } from './modelo-texto'
import { formataTelefone } from './telefone'

/**
 * Modelo do romaneio que vai para o grupo do técnico — igual ao que as
 * atendentes já mandam hoje. Pode ser trocado em empresas.config.romaneio_modelo.
 * Campos disponíveis: {ficha} {numero} {cliente} {telefone} {problema}
 * {endereco} {link_mapa} {empresa} {marca} {praca} {data} {hora} {tecnico}
 * {atendente} {observacoes}
 */
export const ROMANEIO_PADRAO = [
  '🗃️N° da ficha: {ficha}',
  '👤Cliente: {cliente}',
  '🧰Serviço: {problema}',
  '📍Endereço: {endereco}',
  'Link do endereço: {link_mapa}',
  'Empresa: {empresa}',
].join('\n')

export interface DadosRomaneio {
  numero: string
  marca: string
  praca: string
  agendado_data: string | null // yyyy-mm-dd
  agendado_hora: string | null // HH:MM[:SS]
  cliente: string | null
  telefone: string | null
  logradouro: string | null
  numero_endereco: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  cep: string | null
  referencia: string | null
  problema: string | null
  observacoes: string | null
  tecnico: string | null
  atendente: string | null
}

export function dataBR(iso: string | null): string {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export function enderecoEmLinha(e: Pick<DadosRomaneio, 'logradouro' | 'numero_endereco' | 'complemento' | 'bairro' | 'cidade' | 'referencia'>): string {
  const rua = [e.logradouro, e.numero_endereco].filter(Boolean).join(', ')
  const partes = [rua, e.complemento, e.bairro, e.cidade].filter((p) => p && String(p).trim())
  const base = partes.join(' - ')
  return e.referencia ? `${base} (ref.: ${e.referencia})` : base
}

/** "CH-003716" → "3716" */
export function numeroFicha(numero: string): string {
  const d = numero.replace(/\D/g, '').replace(/^0+/, '')
  return d || numero
}

/**
 * Endereço no formato do Google Maps, como as atendentes já usam:
 * "Av. X, 187 - Jardim Camburi, Vitória - ES, 29090-590 (AP 203)"
 */
export function enderecoCompleto(e: Pick<DadosRomaneio, 'logradouro' | 'numero_endereco' | 'complemento' | 'bairro' | 'cidade' | 'uf' | 'cep' | 'referencia'>): string {
  const rua = [e.logradouro, e.numero_endereco].filter(Boolean).join(', ')
  const cidade = [e.cidade, e.uf].filter(Boolean).join(' - ')
  const partes = [[rua, e.bairro].filter(Boolean).join(' - '), cidade, e.cep].filter((p) => p && String(p).trim())
  const extra = [e.complemento, e.referencia && `ref.: ${e.referencia}`].filter(Boolean).join(', ')
  return partes.join(', ') + (extra ? ` (${extra})` : '')
}

/** Link do Google Maps para o endereço (sem complemento/referência). */
export function linkMapa(e: Pick<DadosRomaneio, 'logradouro' | 'numero_endereco' | 'bairro' | 'cidade' | 'uf' | 'cep'>): string | null {
  const q = enderecoCompleto({ ...e, complemento: null, referencia: null })
  if (!e.logradouro && !e.cep) return null
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
}

const MINUSCULAS = new Set(['da', 'das', 'de', 'do', 'dos', 'e'])

/**
 * Texto do jeito que a atendente escreveu. Só se veio TUDO EM MAIÚSCULA
 * (ficha antiga, caps lock) é que vira "Nome Próprio" / "Frase normal".
 */
export function semCaixaAlta(t: string | null | undefined, tipo: 'nome' | 'frase'): string | null | undefined {
  if (!t) return t
  const letras = t.replace(/[^\p{L}]/gu, '')
  if (letras.length < 3 || letras !== letras.toUpperCase()) return t
  const min = t.toLocaleLowerCase('pt-BR')
  if (tipo === 'frase') return min.charAt(0).toLocaleUpperCase('pt-BR') + min.slice(1)
  return min.replace(/\p{L}+/gu, (p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1)))
}

/** Monta o texto do romaneio; linhas que ficaram sem valor são removidas. */
export function montaRomaneio(d: DadosRomaneio, modelo: string = ROMANEIO_PADRAO): string {
  const texto = preencheModelo(modelo, {
    ficha: numeroFicha(d.numero),
    numero: d.numero,
    empresa: d.marca,
    marca: d.marca,
    praca: d.praca,
    data: dataBR(d.agendado_data),
    hora: d.agendado_hora ? d.agendado_hora.slice(0, 5) : '',
    cliente: semCaixaAlta(d.cliente, 'nome'),
    telefone: formataTelefone(d.telefone),
    endereco: enderecoCompleto(d),
    link_mapa: linkMapa(d),
    problema: semCaixaAlta(d.problema, 'frase'),
    observacoes: d.observacoes,
    tecnico: d.tecnico,
    atendente: d.atendente,
  })
  // remove linhas cujo valor ficou vazio ("📞 ", "👤Cliente: ")
  return texto
    .split('\n')
    .filter((linha) => !/^\s*\S{0,3}\s*$/u.test(linha) && !/:\s*$/.test(linha))
    .join('\n')
    .trim()
}
