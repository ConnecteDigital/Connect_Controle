import { preencheModelo } from './modelo-texto'
import { formataTelefone } from './telefone'

/**
 * Modelo padrão do romaneio que vai para o grupo do técnico.
 * PROVISÓRIO: será trocado pelo texto que as atendentes já usam
 * (fica em empresas.config.romaneio_modelo e pode ser editado).
 */
export const ROMANEIO_PADRAO = [
  '*{marca} · {praca}*',
  '*Chamado {numero}*',
  '',
  '📅 {data} às {hora}',
  '👤 {cliente}',
  '📞 {telefone}',
  '📍 {endereco}',
  '🔧 {problema}',
  '{observacoes}',
  '',
  'Técnico: {tecnico}',
  'Atendente: {atendente}',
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

/** Monta o texto do romaneio; linhas que ficaram vazias são removidas. */
export function montaRomaneio(d: DadosRomaneio, modelo: string = ROMANEIO_PADRAO): string {
  const texto = preencheModelo(modelo, {
    numero: d.numero,
    marca: d.marca,
    praca: d.praca,
    data: dataBR(d.agendado_data),
    hora: d.agendado_hora ? d.agendado_hora.slice(0, 5) : 'a combinar',
    cliente: d.cliente,
    telefone: formataTelefone(d.telefone),
    endereco: enderecoEmLinha(d),
    problema: d.problema,
    observacoes: d.observacoes ? `📝 ${d.observacoes}` : '',
    tecnico: d.tecnico ?? 'a definir',
    atendente: d.atendente,
  })
  // remove linhas de rótulo sem valor ("👤 ", "📞 ") e brancos repetidos
  return texto
    .split('\n')
    .filter((linha) => !/^\s*\S{1,2}\s*$/u.test(linha))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
