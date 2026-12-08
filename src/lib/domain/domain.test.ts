import { describe, expect, it } from 'vitest'
import { normalizaTelefone, formataTelefone, mascaraTelefone, telefoneBuscavel, linkWhatsappCompartilhar, linkWhatsappCliente } from './telefone'
import { turnoDe, diaIso } from './turno'
import { validaMudanca, PROXIMOS } from './status'
import { preencheModelo, descricaoServico, camposDoModelo } from './modelo-texto'
import { formataDinheiro, parseDinheiro } from './dinheiro'
import { montaRomaneio, numeroFicha, enderecoCompleto, semCaixaAlta, linkDaLocalizacao, linkMapa } from './romaneio'
import { periodo, hojeSP, intervalo, lerPeriodo, rotuloIntervalo, dataIsoValida } from './periodo'
import { mascaraCep, pracaDaCidade, buscaCep } from './cep'

describe('telefone', () => {
  it('normaliza igual ao banco', () => {
    expect(normalizaTelefone('+55 (21) 97171-1247')).toBe('21971711247')
    expect(normalizaTelefone('21971711247')).toBe('21971711247')
    expect(normalizaTelefone('')).toBeNull()
  })
  it('formata e mascara', () => {
    expect(formataTelefone('21971711247')).toBe('(21) 97171-1247')
    expect(formataTelefone('2133334444')).toBe('(21) 3333-4444')
    expect(mascaraTelefone('2197')).toBe('(21) 97')
    expect(mascaraTelefone('+55 21 97171 1247')).toBe('(21) 97171-1247')
  })
  it('só busca duplicado com DDD + número', () => {
    expect(telefoneBuscavel('97171-1247')).toBe(false)
    expect(telefoneBuscavel('(21) 97171-1247')).toBe(true)
  })
  it('links do WhatsApp', () => {
    expect(linkWhatsappCliente('(21) 97171-1247', 'oi')).toBe('https://api.whatsapp.com/send?phone=5521971711247&text=oi')
    expect(linkWhatsappCompartilhar('a b')).toBe('https://api.whatsapp.com/send?text=a%20b')
    expect(linkWhatsappCompartilhar('🗃️👤')).toContain('%F0%9F%97%83%EF%B8%8F%F0%9F%91%A4')
  })
})

describe('turno', () => {
  it('dia ISO', () => {
    expect(diaIso('2026-11-28')).toBe(6) // sábado
    expect(diaIso('2026-11-29')).toBe(7) // domingo
    expect(diaIso('2026-11-30')).toBe(1) // segunda
  })
  it('mesma regra do banco', () => {
    expect(turnoDe('2026-11-28', '10:30')).toBe('fim_de_semana')
    expect(turnoDe('2026-11-26', '20:15')).toBe('noite')
    expect(turnoDe('2026-11-26', '07:59')).toBe('noite')
    expect(turnoDe('2026-11-26', '08:00')).toBe('comercial')
    expect(turnoDe('2026-11-26', '18:00')).toBe('noite')
    expect(turnoDe('2026-11-28', '10:00', { dias: [1, 2, 3, 4, 5, 6], inicio: '08:00', fim: '12:00' })).toBe('comercial')
  })
})

describe('funil', () => {
  it('valida mudanças', () => {
    expect(validaMudanca('chamado', 'agendado', {})).toMatch(/data/)
    expect(validaMudanca('chamado', 'agendado', { agendado_data: '2026-12-01' })).toBeNull()
    expect(validaMudanca('agendado', 'cancelado', {})).toMatch(/motivo/)
    expect(validaMudanca('agendado', 'cancelado', { motivo_obs: 'desistiu' })).toBeNull()
    expect(validaMudanca('agendado', 'executado', {})).toMatch(/ordem de serviço/)
    expect(validaMudanca('executado', 'cancelado', { motivo_obs: 'x' })).toMatch(/OS/)
  })
  it('executado é fim de linha', () => {
    expect(PROXIMOS.executado).toEqual([])
    expect(PROXIMOS.agendado).toContain('no_local')
  })
})

describe('dinheiro', () => {
  it('formata', () => {
    expect(formataDinheiro(1234.5)).toBe('R$ 1.234,50')
  })
  it('entende o que a atendente digita', () => {
    expect(parseDinheiro('1.234,50')).toBe(1234.5)
    expect(parseDinheiro('1234,5')).toBe(1234.5)
    expect(parseDinheiro('1234.50')).toBe(1234.5)
    expect(parseDinheiro('R$ 300')).toBe(300)
    expect(parseDinheiro('1.234')).toBe(1234)
    expect(parseDinheiro('abc')).toBeNull()
  })
})

describe('modelo de texto do serviço', () => {
  it('preenche e limpa', () => {
    expect(preencheModelo('tubulação {local}, com {eq}.', { local: 'ralo', eq: '' })).toBe('tubulação ralo, com.')
    expect(camposDoModelo('{a} e {b} e {a}')).toEqual(['a', 'b'])
  })
  it('monta a descrição por metro como o sistema antigo', () => {
    const t = descricaoServico(
      'Desobstrução da tubulação {local}, mediante o equipamento {equipamento} ao custo de {valor_unitario} por metro linear, foram utilizados {quantidade} metros, totalizando {valor}.',
      'Desobstrução por metro',
      { local: 'pia da cozinha', equipamento: 'Roto Rooter' },
      12,
      268,
      'M',
    )
    expect(t).toBe('Desobstrução da tubulação pia da cozinha, mediante o equipamento Roto Rooter ao custo de R$ 268,00 por metro linear, foram utilizados 12 metros, totalizando R$ 3.216,00.')
  })
})

describe('romaneio (formato das atendentes)', () => {
  const base = {
    numero: 'CH-003716', marca: 'Rápido', praca: 'Vila Velha', agendado_data: '2026-12-01', agendado_hora: '14:30:00',
    cliente: 'Reinaldo Rodrigues Saiter', telefone: '27999990000', logradouro: 'Av. Augusto Emílio Estelita Lins',
    numero_endereco: '187', complemento: 'AP 203', bairro: 'Jardim Camburi', cidade: 'Vitória', uf: 'ES', cep: '29090-590',
    referencia: null, problema: 'Pia cozinha', observacoes: null, tecnico: 'Ricardo', atendente: 'Ana Julia',
  }
  it('monta igual à mensagem que eles mandam', () => {
    const t = montaRomaneio(base).split('\n')
    expect(t[0]).toBe('🗃️N° da ficha: 3716')
    expect(t[1]).toBe('👤Cliente: Reinaldo Rodrigues Saiter')
    expect(t[2]).toBe('🧰Serviço: Pia cozinha')
    expect(t[3]).toBe('📍Endereço: Av. Augusto Emílio Estelita Lins, 187 - Jardim Camburi, Vitória - ES, 29090-590 (AP 203)')
    expect(t[4]).toMatch(/^Link do endereço: https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=Av\./)
    expect(t[4]).not.toContain('AP%20203')
    expect(t[5]).toBe('Empresa: Rápido')
  })
  it('Rio: a zona vai no topo, antes da ficha', () => {
    const t = montaRomaneio({ ...base, zona: 'Zona Oeste' }).split('\n')
    expect(t[0]).toBe('🗺️ *ZONA OESTE*')
    expect(t[1]).toBe('🗃️N° da ficha: 3716')
    expect(montaRomaneio({ ...base, zona: null })).not.toContain('🗺️')
    expect(montaRomaneio({ ...base, zona: 'Zona Sul' }, 'Ficha {ficha} · {zona}')).toBe('Ficha 3716 · ZONA SUL')
  })
  it('tira a caixa alta só de quem veio tudo maiúsculo', () => {
    expect(semCaixaAlta('MARIA DAS GRAÇAS DE SOUZA', 'nome')).toBe('Maria das Graças de Souza')
    expect(semCaixaAlta('PIA DA COZINHA, RALO', 'frase')).toBe('Pia da cozinha, ralo')
    expect(semCaixaAlta('Condomínio ABC', 'nome')).toBe('Condomínio ABC')
    expect(semCaixaAlta('Pia da cozinha', 'frase')).toBe('Pia da cozinha')
  })
  it('some com as linhas sem dado', () => {
    const t = montaRomaneio({ ...base, problema: null, logradouro: null, cep: null, numero_endereco: null, bairro: null, complemento: null, cidade: null, uf: null })
    expect(t).not.toContain('Serviço')
    expect(t).not.toContain('Link')
    expect(t).not.toContain('Endereço')
  })
  it('localização exata do cliente vai no lugar da busca pelo endereço', () => {
    expect(linkDaLocalizacao('-15.618144,-55.995762')).toBe('https://maps.google.com/?q=-15.618144,-55.995762')
    expect(linkDaLocalizacao(' -15.618144, -55.995762 ')).toBe('https://maps.google.com/?q=-15.618144,-55.995762')
    expect(linkDaLocalizacao('-15,618144 -55,995762')).toBe('https://maps.google.com/?q=-15.618144,-55.995762')
    expect(linkDaLocalizacao('https://maps.google.com/?q=-15.618144,-55.995762')).toBe('https://maps.google.com/?q=-15.618144,-55.995762')
    expect(linkDaLocalizacao('Minha localização: https://maps.app.goo.gl/AbC123xyz.')).toBe('https://maps.app.goo.gl/AbC123xyz')
    expect(linkDaLocalizacao('rua quinze 14')).toBeNull()
    expect(linkDaLocalizacao('')).toBeNull()
    expect(linkDaLocalizacao('0,0')).toBeNull()
    const t = montaRomaneio({ ...base, localizacao: '-15.618144,-55.995762' }).split('\n')
    expect(t[4]).toBe('Link do endereço: https://maps.google.com/?q=-15.618144,-55.995762')
    expect(linkMapa({ ...base, localizacao: null })).toMatch(/maps\/search/)
  })
  it('número da ficha e endereço', () => {
    expect(numeroFicha('CH-000012')).toBe('12')
    expect(enderecoCompleto({ logradouro: 'Rua B', numero_endereco: null, complemento: null, bairro: null, cidade: 'Niterói', uf: 'RJ', cep: null, referencia: 'portão azul' }))
      .toBe('Rua B, Niterói - RJ (ref.: portão azul)')
  })
})

describe('período (fuso SP)', () => {
  const agora = new Date('2026-11-29T02:30:00Z') // 28/11 23:30 em SP
  it('hoje é pelo fuso de São Paulo', () => {
    expect(hojeSP(agora)).toBe('2026-11-28')
  })
  it('atalhos', () => {
    expect(periodo('semana', agora)).toMatchObject({ inicio: '2026-11-23', fim: '2026-11-29' })
    expect(periodo('mes', agora)).toMatchObject({ inicio: '2026-11-01', fim: '2026-11-30' })
    expect(periodo('mes_passado', agora)).toMatchObject({ inicio: '2026-10-01', fim: '2026-10-31' })
    expect(periodo('ontem', agora)).toMatchObject({ inicio: '2026-11-27' })
  })
})

describe('CEP', () => {
  it('máscara', () => expect(mascaraCep('22250040')).toBe('22250-040'))
  it('sugere a praça pela cidade', () => {
    const pracas = [{ id: 'rio', cidades: ['Rio de Janeiro', 'Niterói'] }, { id: 'jf', cidades: ['Juiz de Fora'] }]
    expect(pracaDaCidade(pracas, 'NITEROI')?.id).toBe('rio')
    expect(pracaDaCidade(pracas, 'Bauru')).toBeNull()
  })
  it('consulta ViaCEP (fetch simulado)', async () => {
    const fake = (async () => new Response(JSON.stringify({ logradouro: 'Rua X', bairro: 'Botafogo', localidade: 'Rio de Janeiro', uf: 'RJ' }))) as typeof fetch
    expect(await buscaCep('22250-040', fake)).toEqual({ cep: '22250-040', logradouro: 'Rua X', bairro: 'Botafogo', cidade: 'Rio de Janeiro', uf: 'RJ' })
    const erro = (async () => new Response(JSON.stringify({ erro: true }))) as typeof fetch
    expect(await buscaCep('00000-000', erro)).toBeNull()
    expect(await buscaCep('123', fake)).toBeNull()
  })
})

describe('período escolhido (filtro de datas)', () => {
  const agora = new Date('2026-11-28T15:00:00Z')
  it('ano e ano passado', () => {
    expect(periodo('ano', agora)).toMatchObject({ inicio: '2026-01-01', fim: '2026-12-31', label: 'Este ano' })
    expect(periodo('ano_passado', agora)).toMatchObject({ inicio: '2025-01-01', fim: '2025-12-31' })
  })
  it('rótulo do intervalo', () => {
    expect(rotuloIntervalo('2026-11-01', '2026-11-15', agora)).toBe('01/11 – 15/11')
    expect(rotuloIntervalo('2026-11-05', '2026-11-05', agora)).toBe('05/11/2026')
    expect(rotuloIntervalo('2025-12-20', '2026-01-10', agora)).toBe('20/12/25 – 10/01/26')
  })
  it('intervalo invertido é corrigido', () => {
    expect(intervalo('2026-11-15', '2026-11-01', agora)).toMatchObject({ inicio: '2026-11-01', fim: '2026-11-15' })
  })
  it('datas válidas', () => {
    expect(dataIsoValida('2026-02-29')).toBe(false)
    expect(dataIsoValida('2028-02-29')).toBe(true)
    expect(dataIsoValida('2026-13-01')).toBe(false)
    expect(dataIsoValida(undefined)).toBe(false)
  })
  it('lê a URL', () => {
    expect(lerPeriodo({}, 'hoje', { agora })).toMatchObject({ chave: 'hoje', periodo: { inicio: '2026-11-28' } })
    expect(lerPeriodo({ p: 'mes_passado' }, 'hoje', { agora })).toMatchObject({ chave: 'mes_passado', periodo: { inicio: '2026-10-01' } })
    expect(lerPeriodo({ p: 'tudo' }, 'hoje', { agora })).toEqual({ chave: 'tudo', periodo: null })
    expect(lerPeriodo({ p: 'tudo' }, 'mes', { agora, permitidos: ['hoje', 'mes'] }).chave).toBe('mes')
    expect(lerPeriodo({ p: 'xyz' }, 'mes', { agora }).chave).toBe('mes')
    expect(lerPeriodo({ p: 'custom', de: '2026-11-15', ate: '2026-11-01' }, 'hoje', { agora }))
      .toMatchObject({ chave: 'custom', periodo: { inicio: '2026-11-01', fim: '2026-11-15', label: '01/11 – 15/11' } })
    expect(lerPeriodo({ p: 'personalizado', de: '2026-11-01', ate: '2026-11-02' }, 'hoje', { agora }).chave).toBe('custom')
    expect(lerPeriodo({ p: 'custom', de: 'lixo', ate: '2026-11-02' }, 'semana', { agora }).chave).toBe('semana')
    expect(lerPeriodo({ p: 'custom', de: '2024-01-01', ate: '2026-11-01' }, 'hoje', { agora, maxDias: 366 }).periodo?.inicio).toBe('2025-10-31')
  })
})
