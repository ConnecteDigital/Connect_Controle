import { describe, expect, it } from 'vitest'
import { cpfValido, formataPlaca, mascaraCpf, normalizaPlaca, placaValida, statusTermo } from './multas'

describe('multas', () => {
  it('confere o CPF pelos dígitos verificadores', () => {
    expect(cpfValido('529.982.247-25')).toBe(true)
    expect(cpfValido('52998224725')).toBe(true)
    expect(cpfValido('529.982.247-24')).toBe(false)
    expect(cpfValido('111.111.111-11')).toBe(false)
    expect(cpfValido('123')).toBe(false)
  })

  it('formata o CPF enquanto digita', () => {
    expect(mascaraCpf('529')).toBe('529')
    expect(mascaraCpf('5299822')).toBe('529.982.2')
    expect(mascaraCpf('52998224725')).toBe('529.982.247-25')
    expect(mascaraCpf('529.982.247-2599')).toBe('529.982.247-25')
  })

  it('aceita placa antiga e Mercosul', () => {
    expect(placaValida('abc-1234')).toBe(true)
    expect(placaValida('ABC1D23')).toBe(true)
    expect(placaValida('AB1D234')).toBe(false)
    expect(normalizaPlaca('abc-1d23')).toBe('ABC1D23')
    expect(formataPlaca('ABC1D23')).toBe('ABC-1D23')
  })

  it('status do termo segue a ordem cancelado > descontado > assinado', () => {
    const base = { cancelado_em: null, descontado_em: null, assinado_em: null }
    expect(statusTermo(base)).toBe('aguardando')
    expect(statusTermo({ ...base, assinado_em: 'x' })).toBe('assinado')
    expect(statusTermo({ ...base, assinado_em: 'x', descontado_em: 'y' })).toBe('descontado')
    expect(statusTermo({ ...base, assinado_em: 'x', cancelado_em: 'z' })).toBe('cancelado')
  })
})
