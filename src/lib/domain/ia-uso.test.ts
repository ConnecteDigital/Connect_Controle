import { describe, expect, it } from 'vitest'
import { comparaCampos, custoUsd, limpaCampos, resumoUsoIA, usoDaResposta, type LinhaUsoIA } from './ia-uso'

describe('custo da IA', () => {
  it('flash-lite: US$ 0,30 por milhão de entrada e 2,50 de saída', () => {
    // print do Google: 10.086 entrada + 916 saída ≈ US$ 0,0053 (≈ R$ 0,03)
    expect(custoUsd('gemini-3.5-flash-lite', 10086, 916)).toBeCloseTo(0.005316, 6)
    expect(custoUsd('modelo-desconhecido', 1_000_000, 0)).toBe(0.3)
  })
  it('lê o usage da Interactions API (raciocínio conta como saída)', () => {
    const u = usoDaResposta({ usage: { total_input_tokens: 1200, total_output_tokens: 80, total_thought_tokens: 20 } }, 'm')
    expect(u).toEqual({ modelo: 'm', entrada: 1200, saida: 100 })
    expect(usoDaResposta(null, 'm')).toEqual({ modelo: 'm', entrada: 0, saida: 0 })
  })
})

describe('compara o que a IA pôs com o que foi salvo', () => {
  it('ignora acento, maiúscula e pontuação; separa corrigido de "não pegou"', () => {
    const d = comparaCampos(
      { nome: 'José', bairro: 'Copacabana', cidade: null, problema: 'Pia', numero: '10' },
      { nome: 'jose', bairro: 'Botafogo', cidade: 'Rio de Janeiro', problema: 'Pia', numero: null },
    )
    expect(d.iguais).toBe(2)
    expect(d.corrigidos.map((x) => x.campo).sort()).toEqual(['bairro', 'numero'])
    expect(d.faltou).toEqual([{ campo: 'cidade', ia: null, final: 'Rio de Janeiro' }])
  })
  it('limpa o que chega da tela', () => {
    expect(limpaCampos({ nome: ' Ana ', 'x-y': 'a', n: 3, vazio: '  ' })).toEqual({ nome: 'Ana', n: null, vazio: null })
    expect(limpaCampos('x')).toBeNull()
  })
})

describe('resumo do uso', () => {
  const base = { tipo: 'chamado', origem: 'gravacao', ok: true, erro: null, segundos: 3, tokens_entrada: 1000, tokens_saida: 100, custo_usd: 0.00055, chamado_id: null, chamado_numero: null, sugerido: null, final: null } as const
  it('soma por pessoa, conta acerto e os campos mais mudados', () => {
    const linhas: LinhaUsoIA[] = [
      { ...base, id: '1', criado_em: '', usuario_id: 'a', usuario_nome: 'Ana', sugerido: { nome: 'X', bairro: 'A' }, final: { nome: 'X', bairro: 'B' } },
      { ...base, id: '2', criado_em: '', usuario_id: 'a', usuario_nome: 'Ana', origem: 'texto', ok: false, erro: 'sem crédito', custo_usd: 0 },
      { ...base, id: '3', criado_em: '', usuario_id: 'b', usuario_nome: 'Bia', tipo: 'os', origem: 'arquivo', sugerido: { total: 'R$ 10' }, final: { total: 'R$ 10' } },
    ]
    const r = resumoUsoIA(linhas)
    expect(r.usos).toBe(3)
    expect(r.erros).toBe(1)
    expect(r.salvos).toBe(2)
    expect(r.custoUsd).toBeCloseTo(0.0011, 6)
    expect(r.porOrigem).toEqual({ gravacao: 1, texto: 1, arquivo: 1 })
    expect(r.acerto).toBeCloseTo(2 / 3)
    expect(r.pessoas.map((p) => [p.nome, p.usos, p.salvos, p.acerto])).toEqual([['Ana', 2, 1, 0.5], ['Bia', 1, 1, 1]])
    expect(r.campos).toEqual([{ tipo: 'chamado', campo: 'bairro', corrigido: 1, faltou: 0 }])
  })
})
