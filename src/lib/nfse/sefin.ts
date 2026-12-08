import { request } from 'node:https'
import { gunzipSync, gzipSync } from 'node:zlib'
import { SignedXml } from 'xml-crypto'
import type { Certificado } from './certificado'
import type { Ambiente } from './dps'

/**
 * Sefin Nacional (NFS-e): REST com JSON, autenticado por mTLS com o A1.
 * O XML viaja compactado (gzip) em base64 dentro do JSON.
 * "Produção restrita" é o ambiente de testes (nota sem validade).
 */
export const SEFIN: Record<Ambiente, string> = {
  producao: 'https://sefin.nfse.gov.br/SefinNacional',
  homologacao: 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional',
}

export const consultaPublica = (chave: string) => `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chave}`

const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315'
const ENVELOPED = 'http://www.w3.org/2000/09/xmldsig#enveloped-signature'

/** XMLDSig enveloped (RSA-SHA256) do infDPS, com a assinatura como irmã dele. */
export function assinaDps(xml: string, id: string, cert: Certificado): string {
  const sig = new SignedXml({
    privateKey: cert.chavePem,
    publicCert: cert.certPem,
    signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
    canonicalizationAlgorithm: C14N,
    getKeyInfoContent: () => `<X509Data><X509Certificate>${cert.certBase64}</X509Certificate></X509Data>`,
  })
  sig.addReference({
    xpath: "//*[local-name(.)='infDPS']",
    uri: `#${id}`,
    transforms: [ENVELOPED, C14N],
    digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
  })
  sig.computeSignature(xml, { location: { reference: '/*', action: 'append' } })
  return sig.getSignedXml()
}

export const empacota = (xml: string) => gzipSync(Buffer.from(xml, 'utf8')).toString('base64')
export const desempacota = (b64: string) => gunzipSync(Buffer.from(b64, 'base64')).toString('utf8')

export interface Resposta { status: number; corpo: Record<string, unknown> | null; texto: string }

/** Falha sem resposta (rede, tempo): não dá para saber se a nota saiu. */
export class SemResposta extends Error {}

export function chamaSefin(url: string, cert: Certificado, opcoes: { metodo?: 'GET' | 'POST'; json?: unknown; tempoMs?: number } = {}): Promise<Resposta> {
  const corpo = opcoes.json === undefined ? undefined : JSON.stringify(opcoes.json)
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: opcoes.metodo ?? 'GET',
      key: cert.chavePem,
      cert: [cert.certPem, ...cert.cadeiaPem].join(''),
      minVersion: 'TLSv1.2',
      headers: {
        Accept: 'application/json',
        ...(corpo ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(corpo) } : {}),
      },
    }, (res) => {
      const partes: Buffer[] = []
      res.on('data', (c: Buffer) => partes.push(c))
      res.on('end', () => {
        const texto = Buffer.concat(partes).toString('utf8')
        let j: Record<string, unknown> | null = null
        try { j = JSON.parse(texto) } catch { j = null }
        resolve({ status: res.statusCode ?? 0, corpo: j, texto })
      })
      res.on('error', (e) => reject(new SemResposta(e.message)))
    })
    req.setTimeout(opcoes.tempoMs ?? 45_000, () => req.destroy(new SemResposta('A Receita demorou demais para responder.')))
    req.on('error', (e) => reject(e instanceof SemResposta ? e : new SemResposta(e.message)))
    req.end(corpo)
  })
}

export interface ErroSefin { codigo: string; descricao: string; complemento?: string }

/** Lista de erros da resposta, seja qual for a caixa das chaves. */
export function errosDaResposta(corpo: Record<string, unknown> | null): ErroSefin[] {
  if (!corpo) return []
  const pega = (o: Record<string, unknown>, ...k: string[]) => {
    for (const [ch, v] of Object.entries(o)) if (k.includes(ch.toLowerCase()) && v != null) return String(v)
    return ''
  }
  const listas = Object.entries(corpo).filter(([k]) => ['erros', 'erro'].includes(k.toLowerCase()))
  const itens: unknown[] = listas.flatMap(([, v]) => (Array.isArray(v) ? v : v ? [v] : []))
  return itens
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({ codigo: pega(x, 'codigo', 'code'), descricao: pega(x, 'descricao', 'mensagem', 'message'), complemento: pega(x, 'complemento') || undefined }))
}

export function textoDosErros(erros: ErroSefin[], resp?: Resposta): string {
  if (erros.length) return erros.map((e) => [e.codigo, e.descricao, e.complemento].filter(Boolean).join(' · ')).join(' | ').slice(0, 900)
  if (!resp) return 'Erro desconhecido.'
  if (resp.status === 401 || resp.status === 403) return 'A Receita recusou o certificado (acesso negado). Confira se é o A1 da empresa e se está válido.'
  const t = resp.texto.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return `A Receita respondeu ${resp.status}${t ? `: ${t.slice(0, 300)}` : ''}`
}

export interface NfseAutorizada { chave: string; numero: string; emitidaEm: string | null; xml: string }

/** Campos que importam do XML da NFS-e autorizada. */
export function lerNfse(xml: string): NfseAutorizada {
  const id = xml.match(/<infNFSe[^>]*\sId="NFS(\d{50})"/)?.[1] ?? ''
  const numero = xml.match(/<nNFSe>(\d+)<\/nNFSe>/)?.[1] ?? ''
  const dh = xml.match(/<dhProc>([^<]+)<\/dhProc>/)?.[1] ?? null
  return { chave: id, numero, emitidaEm: dh, xml }
}

/** Envia a DPS assinada. */
export async function enviaDps(ambiente: Ambiente, dpsAssinada: string, cert: Certificado): Promise<
  { ok: true; nfse: NfseAutorizada } | { ok: false; erros: ErroSefin[]; mensagem: string }
> {
  const r = await chamaSefin(`${SEFIN[ambiente]}/nfse`, cert, { metodo: 'POST', json: { dpsXmlGZipB64: empacota(dpsAssinada) } })
  const b64 = r.corpo && (r.corpo.nfseXmlGZipB64 as string | undefined)
  if (r.status >= 200 && r.status < 300 && b64) return { ok: true, nfse: lerNfse(desempacota(b64)) }
  if (r.status >= 500 && !r.corpo) throw new SemResposta(textoDosErros([], r))
  const erros = errosDaResposta(r.corpo)
  return { ok: false, erros, mensagem: textoDosErros(erros, r) }
}

/** A DPS já virou nota? (para repetir sem duplicar) */
export async function notaDaDps(ambiente: Ambiente, dpsId: string, cert: Certificado): Promise<NfseAutorizada | null> {
  const r = await chamaSefin(`${SEFIN[ambiente]}/dps/${dpsId}`, cert)
  if (r.status === 404) return null
  const chave = r.corpo && (r.corpo.chaveAcesso as string | undefined)
  if (r.status !== 200 || !chave) {
    if (r.status >= 400 && r.status < 500) return null
    throw new SemResposta(textoDosErros(errosDaResposta(r.corpo), r))
  }
  const n = await chamaSefin(`${SEFIN[ambiente]}/nfse/${chave}`, cert)
  const b64 = n.corpo && (n.corpo.nfseXmlGZipB64 as string | undefined)
  if (!b64) throw new SemResposta(textoDosErros(errosDaResposta(n.corpo), n))
  return lerNfse(desempacota(b64))
}
