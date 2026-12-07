import { describe, expect, it } from 'vitest'
import { instrucaoOS, normalizaOS } from './ia-os'

const ctx = {
  servicos: [
    { id: 's1', nome: 'Desobstrução' }, { id: 's2', nome: 'Hidrojateamento' },
    { id: 's3', nome: 'Limpeza de caixa de gordura' }, { id: 's4', nome: 'Visita técnica' },
  ],
  tecnicos: [{ id: 't1', nome: 'Ricardo' }, { id: 't2', nome: 'Jorge Lima' }, { id: 't3', nome: 'Igor' }],
  equipamentos: ['Roto Rooter', 'Hidrojateamento', 'Hidromax'],
}

describe('IA da OS', () => {
  it('monta serviços, técnico, equipe e pagamento', () => {
    const s = normalizaOS({
      servicos: [
        { servico: 'Desobstrução', local: 'Pia da cozinha', equipamento: 'roto rooter', valor: 350 },
        { servico: 'Hidrojateamento', por_metro: true, metros: 5, valor: 80 },
      ],
      taxa_visita: 50,
      tecnico: 'ricardo', equipe: ['Jorge', 'Ricardo', 'ajudante Victor'],
      pagamentos: [{ metodo: 'pix', valor: 500 }, { metodo: 'cartao_credito', valor: 300, parcelas: 3 }],
      data_execucao: '2026-12-07', garantia: '90 dias',
    }, ctx)
    expect(s.itens).toHaveLength(3)
    expect(s.itens[0]).toMatchObject({ servicoId: 's1', local: 'Pia da cozinha', equipamento: 'Roto Rooter', valor: 350, porMetro: false })
    expect(s.itens[1]).toMatchObject({ servicoId: 's2', porMetro: true, metros: 5, valor: 80 })
    expect(s.itens[2]).toMatchObject({ servicoId: null, descricao: 'Taxa de visita técnica / deslocamento', valor: 50 })
    expect(s.tecnicoId).toBe('t1')
    expect(s.equipe).toEqual(['Jorge Lima', 'ajudante Victor'])
    expect(s.pagamentos).toEqual([
      { metodo: 'pix', valor: 500, parcelas: 1, pendente: false, vencimento: '' },
      { metodo: 'cartao_credito', valor: 300, parcelas: 3, pendente: false, vencimento: '' },
    ])
    expect(s.avisos).toEqual([]) // 350 + 400 + 50 = 800 = 500 + 300
  })

  it('avisa valor faltando, pagamento que não bate e a receber sem data', () => {
    const sem = normalizaOS({ servicos: [{ servico: 'Desobstrução' }] }, ctx)
    expect(sem.avisos.join(' ')).toMatch(/Faltou o valor/)
    const errado = normalizaOS({ servicos: [{ servico: 'Desobstrução', valor: 400 }], pagamentos: [{ metodo: 'pix', valor: 350 }] }, ctx)
    expect(errado.avisos.join(' ')).toMatch(/não bate/)
    const pend = normalizaOS({ servicos: [{ servico: 'Desobstrução', valor: 400 }], pagamentos: [{ metodo: 'boleto', valor: 400, a_receber: true }] }, ctx)
    expect(pend.pagamentos[0].pendente).toBe(true)
    expect(pend.avisos.join(' ')).toMatch(/vencimento/)
  })

  it('serviço fora do catálogo vira item livre; lixo é ignorado', () => {
    const s = normalizaOS({
      servicos: [{ descricao_livre: 'Troca de 2 m de cano PVC 100mm', valor: 180 }, {}],
      pagamentos: [{ metodo: 'cheque', valor: 10 }, { metodo: 'pix', valor: -5 }],
      tecnico: 'Fulano',
    }, ctx)
    expect(s.itens).toEqual([{ servicoId: null, descricao: 'Troca de 2 m de cano PVC 100mm', local: null, equipamento: null, porMetro: false, metros: null, valor: 180 }])
    expect(s.pagamentos).toEqual([])
    expect(s.avisos.join(' ')).toMatch(/Fulano/)
  })

  it('prompt leva catálogo, técnicos e a data marcada', () => {
    const p = instrucaoOS({ servicos: [{ nome: 'Desobstrução', campos: ['local', 'equipamento'] }], tecnicos: ['Ricardo'], equipamentos: ['Roto Rooter'], problema: 'Pia da cozinha', cliente: 'Maria', dataPrevista: '2026-12-07' }, '2026-12-08')
    expect(p).toContain('- Desobstrução (pede: local, equipamento)')
    expect(p).toContain('- Ricardo')
    expect(p).toContain('marcada para 2026-12-07')
  })
})
