import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import forge from 'node-forge'

/**
 * Certificado A1 (.pfx) da empresa. Fica no banco cifrado com AES-256-GCM;
 * a chave sai da variável NFSE_CHAVE, que só existe na Vercel. Sem ela o
 * texto guardado não serve para nada.
 *
 * node-forge abre o .pfx porque os da ICP-Brasil costumam vir com cifras
 * antigas (RC2/3DES) que o OpenSSL 3 do Node recusa.
 */

export interface Certificado {
  chavePem: string
  certPem: string
  cadeiaPem: string[]
  /** certificado em base64 puro, para o X509Certificate da assinatura */
  certBase64: string
  titular: string
  cnpj: string | null
  validoDe: Date
  validoAte: Date
}

export class ErroCertificado extends Error {}

function chave(): Buffer {
  const k = process.env.NFSE_CHAVE
  if (!k || k.trim().length < 20) {
    throw new ErroCertificado('Falta a variável NFSE_CHAVE na Vercel (um texto secreto com pelo menos 20 caracteres).')
  }
  return createHash('sha256').update(k.trim(), 'utf8').digest()
}

export function cifraCertificado(pfx: Buffer, senha: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', chave(), iv)
  const corpo = Buffer.concat([c.update(JSON.stringify({ pfx: pfx.toString('base64'), senha }), 'utf8'), c.final()])
  return 'v1:' + Buffer.concat([iv, c.getAuthTag(), corpo]).toString('base64')
}

export function decifraCertificado(texto: string): { pfx: Buffer; senha: string } {
  if (!texto.startsWith('v1:')) throw new ErroCertificado('Certificado guardado em formato desconhecido. Envie de novo.')
  const b = Buffer.from(texto.slice(3), 'base64')
  try {
    const d = createDecipheriv('aes-256-gcm', chave(), b.subarray(0, 12))
    d.setAuthTag(b.subarray(12, 28))
    const j = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')) as { pfx: string; senha: string }
    return { pfx: Buffer.from(j.pfx, 'base64'), senha: j.senha }
  } catch (e) {
    if (e instanceof ErroCertificado) throw e
    throw new ErroCertificado('Não deu para abrir o certificado guardado: a NFSE_CHAVE da Vercel mudou? Envie o certificado de novo.')
  }
}

const CERT_BAG = forge.pki.oids.certBag
const KEY_BAG = forge.pki.oids.keyBag
const SHROUDED_BAG = forge.pki.oids.pkcs8ShroudedKeyBag

export function abreCertificado(pfx: Buffer, senha: string): Certificado {
  let p12: forge.pkcs12.Pkcs12Pfx
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(pfx.toString('binary'))), senha)
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    throw new ErroCertificado(/mac could not be verified|invalid password/i.test(msg)
      ? 'Senha do certificado incorreta.'
      : 'Arquivo inválido: precisa ser o certificado A1 (.pfx ou .p12).')
  }

  const chaves = [
    ...(p12.getBags({ bagType: SHROUDED_BAG })[SHROUDED_BAG] ?? []),
    ...(p12.getBags({ bagType: KEY_BAG })[KEY_BAG] ?? []),
  ].map((b) => b.key).filter((k): k is forge.pki.rsa.PrivateKey => !!k)
  const privada = chaves[0]
  if (!privada) throw new ErroCertificado('O arquivo não tem a chave privada do certificado.')

  const certs = (p12.getBags({ bagType: CERT_BAG })[CERT_BAG] ?? []).map((b) => b.cert).filter((c): c is forge.pki.Certificate => !!c)
  const titular = certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n?.toString(16) === privada.n.toString(16))
  if (!titular) throw new ErroCertificado('O certificado do titular não está no arquivo.')

  const certPem = forge.pki.certificateToPem(titular)
  const cn = String(titular.subject.getField('CN')?.value ?? '')
  // e-CNPJ da ICP-Brasil: "RAZAO SOCIAL:12345678000199"
  const cnpj = cn.match(/(\d{14})/)?.[1] ?? null

  return {
    chavePem: forge.pki.privateKeyToPem(privada),
    certPem,
    cadeiaPem: certs.filter((c) => c !== titular).map((c) => forge.pki.certificateToPem(c)),
    certBase64: certPem.replace(/-----(BEGIN|END) CERTIFICATE-----/g, '').replace(/\s+/g, ''),
    titular: cn.replace(/:\d{11,14}$/, '').trim() || cn,
    cnpj,
    validoDe: titular.validity.notBefore,
    validoAte: titular.validity.notAfter,
  }
}

// abrir o .pfx é lento (cifras antigas): guarda aberto enquanto a função estiver quente
let cache: { hash: string; cert: Certificado } | null = null

export function certificadoGuardado(cifrado: string): Certificado {
  const hash = createHash('sha256').update(cifrado).digest('hex')
  if (cache?.hash === hash) return cache.cert
  const { pfx, senha } = decifraCertificado(cifrado)
  const cert = abreCertificado(pfx, senha)
  cache = { hash, cert }
  return cert
}
