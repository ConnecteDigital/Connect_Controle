import { describe, expect, it } from 'vitest'
import { normalizaTelefone, formataTelefone, mascaraTelefone, telefoneBuscavel, linkWhatsappCompartilhar, linkWhatsappCliente } from './telefone'
import { turnoDe, diaIso } from './turno'
import { validaMudanca, PROXIMOS } from './status'
import { preencheModelo, descricaoServico, camposDoModelo } from './modelo-texto'
import { formataDinheiro, parseDinheiro } from './dinheiro'
import { montaRomaneio, enderecoEmLinha } from './romaneio'
import { periodo, hojeSP } from './periodo'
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
    expect(linkWhatsappCliente('(21) 97171-1247', 'oi')).toBe('https://wa.me/5521971711247?text=oi')
    expect(linkWhatsappCompartilhar('a b')).toBe('https://wa.me/?text=a%20b')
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

describe('romaneio', () => {
  const base = {
    numero: 'CH-000123', marca: 'SOS', praca: 'Rio de Janeiro', agendado_data: '2026-12-01', agendado_hora: '14:30:00',
    cliente: 'Maria Souza', telefone: '21988887777', logradouro: 'Rua A', numero_endereco: '10', complemento: 'ap 101',
    bairro: 'Copacabana', cidade: 'Rio de Janeiro', referencia: null, problema: 'Pia da cozinha', observacoes: null,
    tecnico: 'Ricardo', atendente: 'Ana Julia',
  }
  it('monta o texto com os dados do chamado', () => {
    const t = montaRomaneio(base)
    expect(t).toContain('*Chamado CH-000123*')
    expect(t).toContain('📅 01/12/2026 às 14:30')
    expect(t).toContain('📞 (21) 98888-7777')
    expect(t).toContain('📍 Rua A, 10 - ap 101 - Copacabana - Rio de Janeiro')
    expect(t).not.toContain('📝')
  })
  it('some com as linhas sem dado', () => {
    const t = montaRomaneio({ ...base, telefone: null, problema: null })
    expect(t).not.toContain('📞')
    expect(t).not.toContain('🔧')
  })
  it('endereço com referência', () => {
    expect(enderecoEmLinha({ logradouro: 'Rua B', numero_endereco: null, complemento: null, bairro: null, cidade: 'Niterói', referencia: 'portão azul' }))
      .toBe('Rua B - Niterói (ref.: portão azul)')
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
