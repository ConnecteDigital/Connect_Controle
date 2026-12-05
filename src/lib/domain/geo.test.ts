import { describe, expect, it } from 'vitest'
import { avaliaGeocode, chaveGeo, palavrasDaRua } from './geo'
import { linkMapa } from './romaneio'

const end = { logradouro: 'Rua Quinze', numero_endereco: '14', bairro: 'Cohab São Gonçalo', cidade: 'Cuiabá', uf: 'MT', cep: '78090-816' }
const chave = chaveGeo(end)!
const comp = (long_name: string, ...types: string[]) => ({ long_name, short_name: long_name, types })
const resp = (o: { tipos?: string[]; lt?: string; rua?: string; num?: string; cidade?: string }) => ({
  status: 'OK',
  results: [{
    formatted_address: 'x', types: o.tipos ?? ['street_address'],
    geometry: { location: { lat: -15.618144, lng: -55.995762 }, location_type: o.lt ?? 'ROOFTOP' },
    address_components: [
      ...(o.num ? [comp(o.num, 'street_number')] : []),
      ...(o.rua ? [comp(o.rua, 'route')] : []),
      comp(o.cidade ?? 'Cuiabá', 'administrative_area_level_2', 'political'),
    ],
  }],
})

describe('coordenadas pelo endereço digitado', () => {
  it('chave = endereço sem complemento', () => {
    expect(chave).toBe('Rua Quinze, 14 - Cohab São Gonçalo, Cuiabá - MT, 78090-816')
    expect(chaveGeo({ ...end, logradouro: null })).toBeNull()
  })
  it('"Rua Quinze" e "R. 15" são a mesma rua', () => {
    expect([...palavrasDaRua('Rua Quinze')]).toEqual(['15'])
    expect([...palavrasDaRua('R. 15')]).toEqual(['15'])
    expect([...palavrasDaRua('Av. Fernando Corrêa da Costa')]).toEqual(['fernando', 'correa', 'costa'])
    expect([...palavrasDaRua('Rua A')]).toEqual(['a'])
  })
  it('achou a casa → exato', () => {
    expect(avaliaGeocode(resp({ rua: 'R. 15', num: '14' }), end, chave).precisao).toBe('exato')
  })
  it('achou a rua mas não o número → rua', () => {
    expect(avaliaGeocode(resp({ rua: 'Rua Quinze', tipos: ['route'], lt: 'GEOMETRIC_CENTER' }), end, chave).precisao).toBe('rua')
  })
  it('outra rua, outra cidade ou só o bairro → aproximado (não usa)', () => {
    expect(avaliaGeocode(resp({ rua: 'Rua Dezesseis', num: '14' }), end, chave).precisao).toBe('aproximado')
    expect(avaliaGeocode(resp({ rua: 'Rua Quinze', num: '14', cidade: 'Várzea Grande' }), end, chave).precisao).toBe('aproximado')
    expect(avaliaGeocode(resp({ tipos: ['neighborhood'], lt: 'APPROXIMATE' }), end, chave).precisao).toBe('aproximado')
    expect(avaliaGeocode({ status: 'ZERO_RESULTS', results: [] }, end, chave).precisao).toBe('nao_achou')
  })
  it('link: colada > coordenada achada > busca', () => {
    const g = avaliaGeocode(resp({ rua: 'R. 15', num: '14' }), end, chave)
    expect(linkMapa(end, g)).toBe('https://maps.google.com/?q=-15.618144,-55.995762')
    expect(linkMapa({ ...end, localizacao: 'https://maps.app.goo.gl/xyz' }, g)).toBe('https://maps.app.goo.gl/xyz')
    expect(linkMapa(end, { ...g, precisao: 'aproximado' })).toMatch(/maps\/search/)
  })
})
