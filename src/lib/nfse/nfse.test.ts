import { describe, expect, it } from 'vitest'
import forge from 'node-forge'
import { SignedXml } from 'xml-crypto'
import { dataHoraBrasilia, idDps, montaDps, type DadosDps } from './dps'
import { cnpjValido, cpfValido, descricaoDaOs, issRetido, tipoDoc, valoresDaNota } from './regras'
import { abreCertificado, cifraCertificado, decifraCertificado } from './certificado'
import { assinaDps, errosDaResposta, lerNfse } from './sefin'
import { codigoIbge } from './danfse/ibge-municipalities'

const base: DadosDps = {
  ambiente: 'homologacao',
  leiaute: 'antigo',
  serie: '1',
  numero: 12,
  emissao: new Date('2026-12-08T15:00:00Z'),
  competencia: '2026-12-08',
  prestador: { cnpj: '49573820000161', ibge: '3506003', fone: '(14) 99657-7841', email: 'x@y.com', opSimpNac: 3, regApTribSN: 1, regEspTrib: 0, pTotTribSN: 0 },
  tomador: { doc: '11.222.333/0001-81', nome: 'LOJA TESTE & CIA', endereco: { ibge: '3506003', cep: '17013-411', logradouro: 'RUA TESTE', numero: '5-78', bairro: 'CENTRO' } },
  servico: { localIbge: '3506003', cTribNac: '071301', cNBS: '118032100', descricao: 'Desobstrução <pia>\nGarantia: 60 dias' },
  valor: 2976,
  issRetido: true,
  aliquota: 2,
}

describe('DPS', () => {
  it('id com 45 posições', () => {
    const id = idDps('3506003', '49573820000161', '1', 12)
    expect(id).toBe('DPS350600324957382000016100001000000000000012')
    expect(id).toHaveLength(45)
  })

  it('hora de Brasília', () => {
    expect(dataHoraBrasilia(new Date('2026-12-08T15:04:05Z'))).toBe('2026-12-08T12:04:05-03:00')
  })

  it('monta com ISS retido, escapando texto', () => {
    const { xml } = montaDps(base)
    expect(xml).toContain('<tpRetISSQN>2</tpRetISSQN><pAliq>2.00</pAliq>')
    expect(xml).toContain('<CNPJ>11222333000181</CNPJ><xNome>LOJA TESTE &amp; CIA</xNome>')
    expect(xml).toContain('<xDescServ>Desobstrução &lt;pia&gt;\nGarantia: 60 dias</xDescServ><cNBS>118032100</cNBS>')
    expect(xml).toContain('<pTotTribSN>0.00</pTotTribSN>')
    expect(xml).not.toContain('finNFSe')
    expect(xml).toContain('<vServ>2976.00</vServ>')
  })

  it('sem retenção não leva alíquota; pessoa física só nome e CPF', () => {
    const { xml } = montaDps({ ...base, issRetido: false, tomador: { doc: '529.982.247-25', nome: 'Maria' } })
    expect(xml).toContain('<tpRetISSQN>1</tpRetISSQN></tribMun>')
    expect(xml).toContain('<toma><CPF>52998224725</CPF><xNome>Maria</xNome></toma>')
  })

  it('leiaute novo: finNFSe e cNBS antes da descrição', () => {
    const { xml } = montaDps({ ...base, leiaute: 'novo' })
    expect(xml).toContain('<tpEmit>1</tpEmit><finNFSe>0</finNFSe><cLocEmi>')
    expect(xml).toContain('<cTribNac>071301</cTribNac><cNBS>118032100</cNBS><xDescServ>')
  })

  it('leiaute 1.02: versão nova e indDest depois do tomador', () => {
    const { xml } = montaDps({ ...base, leiaute: 'v102', tomador: { doc: '529.982.247-25', nome: 'Maria' } })
    expect(xml).toContain('versao="1.02"')
    expect(xml).toContain('<tpEmit>1</tpEmit><finNFSe>0</finNFSe><cLocEmi>')
    expect(xml).toContain('</toma><indDest>0</indDest><serv>')
    const s = montaDps({ ...base, leiaute: 'v102s' }).xml
    expect(s).toContain('versao="1.02"')
    expect(s).not.toContain('indDest')
    expect(montaDps(base).xml).toContain('versao="1.01"')
  })

  it('sem documento não manda tomador', () => {
    const { xml } = montaDps({ ...base, tomador: { doc: '', nome: 'Fulano' } })
    expect(xml).not.toContain('<toma>')
  })
})

describe('regras', () => {
  it('documentos', () => {
    expect(cpfValido('529.982.247-25')).toBe(true)
    expect(cpfValido('111.111.111-11')).toBe(false)
    expect(cnpjValido('49.573.820/0001-61')).toBe(true)
    expect(cnpjValido('49.573.820/0001-62')).toBe(false)
    expect(tipoDoc('')).toBe('nenhum')
    expect(tipoDoc('123')).toBe('invalido')
  })

  it('ISS retido para CNPJ da cidade do serviço', () => {
    expect(issRetido('11222333000181', '3506003', '3506003')).toBe(true)
    expect(issRetido('11444777000161', '3304557', '3506003')).toBe(false)
    expect(issRetido('11444777000161', '3136702', '3136702')).toBe(true)
    expect(issRetido('52998224725', '3506003', '3506003')).toBe(false)
    expect(issRetido('11222333000181', '3506003', '')).toBe(false)
  })

  it('valores', () => {
    expect(valoresDaNota(2976, true, 2)).toEqual({ valorIss: 59.52, liquido: 2916.48 })
    expect(valoresDaNota(2800, false, 2)).toEqual({ valorIss: 0, liquido: 2800 })
  })

  it('IBGE pelo nome', () => {
    expect(codigoIbge('Rio de Janeiro', 'RJ')).toBe('3304557')
    expect(codigoIbge('cuiaba', 'mt')).toBe('5103403')
    expect(codigoIbge('Bauru', 'SP')).toBe('3506003')
    expect(codigoIbge('Bauru', 'RJ')).toBeUndefined()
  })

  it('descrição da OS', () => {
    const t = descricaoDaOs({
      itens: [{ descricao: 'Referente à execução do serviço de desobstrução da pia da cozinha', quantidade: 12, unidade: 'M', valor_unitario: 278, total: 3336 }],
      desconto: 536,
      total: 2800,
      pagamentos: [{ metodo: 'pix', valor: 2800 }],
      garantia: '90',
    })
    expect(t).toContain('pia da cozinha. Valor de R$')
    expect(t).toContain('foram utilizados 12 metros lineares')
    expect(t).toContain('Desconto de R$')
    expect(t).toContain('via Pix')
    expect(t).toMatch(/Garantia: 90 dias\.$/)
  })
})

describe('certificado e assinatura', () => {
  const keys = forge.pki.rsa.generateKeyPair(1024)
  const c = forge.pki.createCertificate()
  c.publicKey = keys.publicKey
  c.serialNumber = '01'
  c.validity.notBefore = new Date('2026-01-01')
  c.validity.notAfter = new Date('2027-01-01')
  const attrs = [{ name: 'commonName', value: 'EMPRESA TESTE LTDA:49573820000161' }]
  c.setSubject(attrs)
  c.setIssuer(attrs)
  c.sign(keys.privateKey, forge.md.sha256.create())
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [c], 'segredo123', { algorithm: '3des' })
  const pfx = Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary')

  it('abre o .pfx e lê CNPJ, titular e validade', () => {
    const cert = abreCertificado(pfx, 'segredo123')
    expect(cert.cnpj).toBe('49573820000161')
    expect(cert.titular).toBe('EMPRESA TESTE LTDA')
    expect(cert.validoAte.getUTCFullYear()).toBe(2027)
    expect(() => abreCertificado(pfx, 'errada')).toThrow(/Senha/)
  })

  it('cifra e decifra com a NFSE_CHAVE', () => {
    process.env.NFSE_CHAVE = 'uma-chave-de-teste-bem-comprida-123'
    const t = cifraCertificado(pfx, 'segredo123')
    expect(t.startsWith('v1:')).toBe(true)
    expect(decifraCertificado(t).senha).toBe('segredo123')
    process.env.NFSE_CHAVE = 'outra-chave-de-teste-bem-comprida-456'
    expect(() => decifraCertificado(t)).toThrow(/NFSE_CHAVE/)
  })

  it('assina o infDPS e a assinatura confere', () => {
    const cert = abreCertificado(pfx, 'segredo123')
    const { id, xml } = montaDps(base)
    const assinado = assinaDps(xml, id, cert)
    expect(assinado).toMatch(/<\/infDPS><Signature xmlns="http:\/\/www\.w3\.org\/2000\/09\/xmldsig#">/)
    expect(assinado).toContain(`URI="#${id}"`)
    const v = new SignedXml({ publicCert: cert.certPem })
    const sig = assinado.match(/<Signature[\s\S]*<\/Signature>/)![0]
    v.loadSignature(sig)
    expect(v.checkSignature(assinado)).toBe(true)
  })
})

describe('respostas da Sefin', () => {
  it('erros em qualquer caixa', () => {
    expect(errosDaResposta({ erros: [{ Codigo: 'E0625', Descricao: 'Alíquota proibida' }] })).toEqual([{ codigo: 'E0625', descricao: 'Alíquota proibida', complemento: undefined }])
    expect(errosDaResposta({ erro: { codigo: 'E1', descricao: 'x', complemento: 'y' } })[0].complemento).toBe('y')
  })

  it('lê chave e número da NFS-e', () => {
    const n = lerNfse('<NFSe><infNFSe Id="NFS35060032249573820000161000000000000112612000000001"><nNFSe>121</nNFSe><dhProc>2026-12-03T16:22:34-03:00</dhProc></infNFSe></NFSe>')
    expect(n.chave).toBe('35060032249573820000161000000000000112612000000001')
    expect(n.numero).toBe('121')
  })
})
