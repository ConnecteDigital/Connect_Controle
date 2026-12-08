/**
 * DPS (Declaração de Prestação de Serviço) da NFS-e Nacional, leiautes 1.01 e 1.02.
 * Só monta o XML (sem assinar e sem enviar): é puro e testável.
 *
 * Regras que a Sefin aplica e que valem aqui (ME/EPP do Simples):
 * - pAliq só com ISS retido (sem retenção é proibido: E0625);
 * - totTrib de ME/EPP vai em pTotTribSN, nunca indTotTrib (E0712);
 * - o grupo IBSCBS é opcional para o Simples até 2027: fica de fora.
 */

export type Ambiente = 'homologacao' | 'producao'
/**
 * Variações do leiaute que a Sefin já aceitou (a Receita mudou o esquema várias vezes):
 * - antigo: 1.01 original;
 * - novo: 1.01 com finNFSe em infDPS e cNBS antes de xDescServ (esquemas de 2026-10-20);
 * - v102: versao="1.02" (NT 009, produção restrita desde 07/12/2026) + indDest depois de toma;
 * - v102s: versao="1.02" sem indDest.
 */
export type Leiaute = 'antigo' | 'novo' | 'v102' | 'v102s'

export interface EnderecoTomador {
  ibge: string
  cep: string
  logradouro: string
  numero: string
  complemento?: string | null
  bairro: string
}

export interface DadosDps {
  ambiente: Ambiente
  leiaute: Leiaute
  serie: string
  numero: number
  emissao: Date
  /** AAAA-MM-DD */
  competencia: string
  prestador: {
    cnpj: string
    ibge: string
    fone?: string | null
    email?: string | null
    opSimpNac: number
    regApTribSN: number
    regEspTrib: number
    pTotTribSN: number
  }
  tomador?: {
    doc: string
    nome: string
    endereco?: EnderecoTomador | null
    fone?: string | null
    email?: string | null
  } | null
  servico: {
    localIbge: string
    cTribNac: string
    cNBS?: string | null
    descricao: string
  }
  valor: number
  issRetido: boolean
  aliquota?: number | null
}

export const VERSAO_APLICATIVO = 'ConnectControle1.0'
export const NAMESPACE = 'http://www.sped.fazenda.gov.br/nfse'

const so = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

export function idDps(ibge: string, cnpj: string, serie: string, numero: number): string {
  return `DPS${so(ibge).padStart(7, '0')}2${so(cnpj).padStart(14, '0')}${so(serie).padStart(5, '0')}${String(numero).padStart(15, '0')}`
}

/** Data e hora de Brasília (-03:00), como a Sefin quer. */
export function dataHoraBrasilia(d: Date): string {
  const b = new Date(d.getTime() - 3 * 3600_000)
  return b.toISOString().slice(0, 19) + '-03:00'
}

export const valorXml = (v: number) => (Math.round(v * 100) / 100).toFixed(2)

function escapa(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

/** Texto de uma linha: sem controles, espaços colapsados, sem espaço nas pontas. */
export function textoLinha(s: string | null | undefined, max: number): string {
  return (s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim()
}

/** Texto com quebra de linha (descrição do serviço). */
export function textoLongo(s: string | null | undefined, max: number): string {
  return (s ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
    .trim()
}

type No = string | null | undefined | false

const el = (tag: string, v: string | number | null | undefined) =>
  v === null || v === undefined || v === '' ? null : `<${tag}>${escapa(String(v))}</${tag}>`

const grupo = (tag: string, filhos: No[], attrs = '') => {
  const corpo = filhos.filter(Boolean).join('')
  return corpo ? `<${tag}${attrs}>${corpo}</${tag}>` : null
}

export function montaDps(d: DadosDps): { id: string; xml: string } {
  const id = idDps(d.prestador.ibge, d.prestador.cnpj, d.serie, d.numero)
  const v102 = d.leiaute === 'v102' || d.leiaute === 'v102s'
  const novo = d.leiaute === 'novo' || v102
  const t = d.tomador
  const doc = so(t?.doc)
  const end = t?.endereco

  const toma = t && doc ? grupo('toma', [
    doc.length === 14 ? el('CNPJ', doc) : el('CPF', doc),
    el('xNome', textoLinha(t.nome, 300)),
    end ? grupo('end', [
      grupo('endNac', [el('cMun', so(end.ibge)), el('CEP', so(end.cep))]),
      el('xLgr', textoLinha(end.logradouro, 255)),
      el('nro', textoLinha(end.numero, 60)),
      el('xCpl', textoLinha(end.complemento, 156)),
      el('xBairro', textoLinha(end.bairro, 60)),
    ]) : null,
    el('fone', so(t.fone).length >= 6 ? so(t.fone).slice(0, 20) : null),
    el('email', textoLinha(t.email, 80) || null),
  ]) : null

  const descricao = el('xDescServ', textoLongo(d.servico.descricao, 2000))
  const nbs = el('cNBS', so(d.servico.cNBS) || null)

  const infDps = grupo('infDPS', [
    el('tpAmb', d.ambiente === 'producao' ? 1 : 2),
    el('dhEmi', dataHoraBrasilia(d.emissao)),
    el('verAplic', VERSAO_APLICATIVO),
    el('serie', so(d.serie)),
    el('nDPS', d.numero),
    el('dCompet', d.competencia),
    el('tpEmit', 1),
    novo ? el('finNFSe', 0) : null,
    el('cLocEmi', so(d.prestador.ibge)),
    grupo('prest', [
      el('CNPJ', so(d.prestador.cnpj)),
      el('fone', so(d.prestador.fone).length >= 6 ? so(d.prestador.fone) : null),
      el('email', textoLinha(d.prestador.email, 80) || null),
      grupo('regTrib', [
        el('opSimpNac', d.prestador.opSimpNac),
        d.prestador.opSimpNac === 3 ? el('regApTribSN', d.prestador.regApTribSN) : null,
        el('regEspTrib', d.prestador.regEspTrib),
      ]),
    ]),
    toma,
    d.leiaute === 'v102' ? el('indDest', 0) : null,
    grupo('serv', [
      grupo('locPrest', [el('cLocPrestacao', so(d.servico.localIbge))]),
      grupo('cServ', [
        el('cTribNac', so(d.servico.cTribNac)),
        ...(novo ? [nbs, descricao] : [descricao, nbs]),
      ]),
    ]),
    grupo('valores', [
      grupo('vServPrest', [el('vServ', valorXml(d.valor))]),
      grupo('trib', [
        grupo('tribMun', [
          el('tribISSQN', 1),
          el('tpRetISSQN', d.issRetido ? 2 : 1),
          d.issRetido && d.aliquota ? el('pAliq', valorXml(d.aliquota)) : null,
        ]),
        grupo('totTrib', [
          d.prestador.opSimpNac === 3 ? el('pTotTribSN', valorXml(d.prestador.pTotTribSN)) : el('indTotTrib', 0),
        ]),
      ]),
    ]),
  ], ` Id="${id}"`)

  const xml = `<?xml version="1.0" encoding="UTF-8"?><DPS xmlns="${NAMESPACE}" versao="${v102 ? '1.02' : '1.01'}">${infDps}</DPS>`
  return { id, xml }
}
