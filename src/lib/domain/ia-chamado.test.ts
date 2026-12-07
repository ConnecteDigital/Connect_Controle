import { describe, expect, it } from 'vitest'
import { achaPorNome, diaDaSemana, instrucaoIA, normalizaSugestao, textoDaResposta } from './ia-chamado'
import { codificaWav } from '../audio-wav'

const ctx = {
  praca: 'Cuiabá',
  cidades: null,
  problemas: ['Pia da cozinha', 'Vaso sanitário', 'Ralo', 'Caixa de gordura', 'Outro'],
  tecnicos: [{ id: 't1', nome: 'João Carlos' }, { id: 't2', nome: 'Marcos Souza' }],
  motivos: [{ id: 'm1', nome: 'Achou caro' }, { id: 'm2', nome: 'Fechou com outro' }],
}

describe('IA do chamado', () => {
  it('troca nomes por ids e limpa telefone/CEP', () => {
    const s = normalizaSugestao({
      nome: 'Maria Teste', telefone: '+55 (65) 99999-0000', cep: '78.000-000',
      logradouro: 'Rua Quinze', numero: '14', bairro: 'Cohab', cidade: 'Cuiabá', uf: 'mt',
      problemas: ['pia da cozinha', 'Vaso Sanitario'], problema_outro: 'cano da área',
      situacao: 'agendado', agendado_data: '2026-12-08', agendado_hora: '9:00', tecnico: 'joão',
      canal: 'whatsapp',
    }, ctx)
    expect(s.telefone).toBe('5565999990000')
    expect(s.cep).toBe('78000000')
    expect(s.uf).toBe('MT')
    expect(s.problema).toBe('Pia da cozinha, Vaso sanitário, cano da área')
    expect(s.situacao).toBe('agendado')
    expect(s.agData).toBe('2026-12-08')
    expect(s.agHora).toBe('09:00')
    expect(s.tecnicoId).toBe('t1')
    expect(s.avisos).toEqual([])
    expect(s.preenchidos).toBeGreaterThan(5)
  })

  it('avisa o que a atendente precisa olhar', () => {
    const s = normalizaSugestao({ situacao: 'agendado', agendado_data: '2026-02-31', tecnico: 'Pedro' }, ctx)
    expect(s.agData).toBeNull()
    expect(s.tecnicoId).toBeNull()
    expect(s.avisos.join(' ')).toMatch(/data/)
    expect(s.avisos.join(' ')).toMatch(/Pedro/)
    const r = normalizaSugestao({ situacao: 'recusado', motivo_recusa: 'achou caro demais' }, ctx)
    expect(r.motivoId).toBe('m1')
    const sem = normalizaSugestao({ situacao: 'recusado' }, ctx)
    expect(sem.avisos.join(' ')).toMatch(/motivo/)
  })

  it('avisa cidade fora da base', () => {
    const es = { ...ctx, praca: 'Espírito Santo', cidades: ['Vitória', 'Vila Velha', 'Serra'] }
    expect(normalizaSugestao({ cidade: 'Vila Velha' }, es).avisos).toEqual([])
    expect(normalizaSugestao({ cidade: 'Cuiabá' }, es).avisos.join(' ')).toMatch(/não é desta base/)
    expect(normalizaSugestao({ praca_mencionada: 'Juiz de Fora' }, ctx).avisos.join(' ')).toMatch(/Juiz de Fora/)
  })

  it('ignora lixo e valores "null" em texto', () => {
    const s = normalizaSugestao({ nome: 'null', situacao: 'inventada', canal: 'email', cep: '123' }, ctx)
    expect(s.nome).toBeNull()
    expect(s.situacao).toBeNull()
    expect(s.canal).toBeNull()
    expect(s.cep).toBeNull()
    expect(s.preenchidos).toBe(0)
  })

  it('acha por primeiro nome só se não houver dúvida', () => {
    const itens = [{ id: '1', nome: 'João Carlos' }, { id: '2', nome: 'João Pedro' }, { id: '3', nome: 'Marcos' }]
    expect(achaPorNome(itens, 'João')).toBeNull()
    expect(achaPorNome(itens, 'joao pedro')?.id).toBe('2')
    expect(achaPorNome(itens, 'Marcos Silva')?.id).toBe('3')
  })

  it('lê a resposta da Interactions API', () => {
    const ok = textoDaResposta({ status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: '{"nome":"Ana"}' }] }] })
    expect(ok).toEqual({ ok: true, dados: { nome: 'Ana' } })
    expect(textoDaResposta({ status: 'completed', steps: [] }).ok).toBe(false)
    expect(textoDaResposta({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'oi' }] }] }).ok).toBe(false)
    expect(textoDaResposta({ status: 'failed' }).ok).toBe(false)
  })

  it('prompt leva data, base e listas', () => {
    expect(diaDaSemana('2026-12-07')).toBe('segunda-feira')
    const p = instrucaoIA({ praca: 'Cuiabá', marca: 'SOS', cidades: null, problemas: ['Ralo'], tecnicos: ['João'], motivos: [] }, '2026-12-07', '10:30')
    expect(p).toContain('segunda-feira, 2026-12-07')
    expect(p).toContain('- Ralo')
    expect(p).toContain('- João')
  })

  it('gera WAV 16 kHz mono válido', async () => {
    const wav = codificaWav(new Float32Array([0, 0.5, -0.5, 1]), 16000)
    const v = new DataView(await wav.arrayBuffer())
    expect(wav.size).toBe(44 + 8)
    expect(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3))).toBe('RIFF')
    expect(v.getUint16(22, true)).toBe(1)
    expect(v.getUint32(24, true)).toBe(16000)
    expect(v.getInt16(44 + 6, true)).toBe(0x7fff)
  })
})
