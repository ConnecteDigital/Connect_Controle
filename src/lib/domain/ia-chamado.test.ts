import { describe, expect, it } from 'vitest'
import { achaPorNome, diaDaSemana, instrucaoIA, normalizaSugestao, telefoneDaIA, textoDaResposta } from './ia-chamado'
import { escolheCep, numeroNaFaixa, nomeDaRua } from './cep'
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
    expect(s.telefone).toBe('65999990000')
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

  it('telefone: não aceita DDD inventado', () => {
    expect(telefoneDaIA('2173999059858').tel).toBe('73999059858')
    expect(telefoneDaIA('+55 73 99905-9858').tel).toBe('73999059858')
    expect(telefoneDaIA('021 3333-4444').tel).toBe('2133334444')
    expect(telefoneDaIA('99905-9858')).toEqual({ tel: '999059858', semDdd: true })
    expect(normalizaSugestao({ telefone: '999059858' }, ctx).avisos.join(' ')).toMatch(/DDD/)
  })

  it('CPF/CNPJ dito no áudio', () => {
    expect(normalizaSugestao({ cpf_cnpj: '529.982.247-25' }, ctx).cpf).toBe('52998224725')
    const errado = normalizaSugestao({ cpf_cnpj: '12345678900' }, ctx)
    expect(errado.cpf).toBe('12345678900')
    expect(errado.avisos.join(' ')).toMatch(/CPF\/CNPJ/)
  })

  it('Rio: zona da capital completa a cidade; zona não vira "outra praça"', () => {
    const zonas = [{ id: 'z1', nome: 'Zona Sul' }, { id: 'z3', nome: 'Zona Oeste' }, { id: 'z4', nome: 'Baixada' }]
    const rio = { ...ctx, praca: 'Rio de Janeiro', zonas, cidadesBase: ['Rio de Janeiro', 'Niterói', 'Nova Iguaçu'] }
    const s = normalizaSugestao({ logradouro: 'Rua do Cruzeiro', bairro: 'Cruzeiro', zona: 'Zona Oeste', praca_mencionada: 'Zona Oeste' }, rio)
    expect(s.regiaoId).toBe('z3')
    expect(s.cidade).toBe('Rio de Janeiro')
    expect(s.cidadeDeduzida).toBe(true)
    expect(s.avisos).toEqual([])
    // a IA esqueceu o campo zona, mas escreveu no resumo
    expect(normalizaSugestao({ resumo: 'Pia entupida na zona oeste' }, rio).regiaoId).toBe('z3')
    // Baixada não diz a cidade: avisa
    const bx = normalizaSugestao({ logradouro: 'Rua A', zona: 'Baixada' }, rio)
    expect(bx.cidade).toBeNull()
    expect(bx.avisos.join(' ')).toMatch(/cidade não foi dita/)
    // base de uma cidade só
    expect(normalizaSugestao({ logradouro: 'Rua do Imperador' }, { ...ctx, praca: 'Petrópolis', cidadesBase: ['Petrópolis'] }).cidade).toBe('Petrópolis')
  })

  it('zona dita no áudio', () => {
    const zonas = [{ id: 'z1', nome: 'Zona Sul' }, { id: 'z2', nome: 'Zona Norte' }, { id: 'z3', nome: 'Baixada' }]
    expect(normalizaSugestao({ zona: 'Zona Sul' }, { ...ctx, zonas }).regiaoId).toBe('z1')
    expect(normalizaSugestao({ zona: 'norte' }, { ...ctx, zonas }).regiaoId).toBe('z2')
    expect(normalizaSugestao({ zona: 'Leste' }, { ...ctx, zonas }).regiaoId).toBeNull()
  })
})

describe('CEP pelo endereço', () => {
  const barata = [
    ['22011-001', 'até 245 - lado ímpar'], ['22011-900', '194'], ['22051-002', 'de 572 ao fim - lado par'],
    ['22051-001', 'de 573 ao fim - lado ímpar'], ['22040-002', 'de 208 a 570 - lado par'],
    ['22040-001', 'de 247 a 571 - lado ímpar'], ['22011-002', 'até 206 - lado par'],
  ].map(([cep, complemento]) => ({ cep, complemento, logradouro: 'Rua Barata Ribeiro', bairro: 'Copacabana', localidade: 'Rio de Janeiro', uf: 'RJ' }))

  it('lê as faixas de numeração', () => {
    expect(numeroNaFaixa('até 245 - lado ímpar', 101)).toBe(true)
    expect(numeroNaFaixa('até 245 - lado ímpar', 100)).toBe(false)
    expect(numeroNaFaixa('de 208 a 570 - lado par', 300)).toBe(true)
    expect(numeroNaFaixa('de 573 ao fim - lado ímpar', 9001)).toBe(true)
    expect(numeroNaFaixa('', 5)).toBe(true)
    expect(nomeDaRua('Av. Jerônimo Monteiro')).toBe('jeronimo monteiro')
  })

  it('escolhe o CEP certo pela rua e número', () => {
    expect(escolheCep(barata, { logradouro: 'Barata Ribeiro', numero: '300' })).toBe('22040-002')
    expect(escolheCep(barata, { logradouro: 'Rua Barata Ribeiro', numero: '574', bairro: 'Copacabana' })).toBe('22051-002')
    expect(escolheCep(barata, { logradouro: 'Rua Barata Ribeiro', numero: '194' })).toBe('22011-002')
    expect(escolheCep(barata, { logradouro: 'Rua Barata Ribeiro' })).toBeNull() // sem número: dúvida
    const unico = [{ cep: '45345-000', logradouro: '', complemento: '', bairro: '', localidade: 'Jaguaquara', uf: 'BA' }]
    expect(escolheCep(unico, { logradouro: 'Rua do Cruzeiro', numero: '176' })).toBe('45345-000')
    expect(escolheCep([], { logradouro: 'Rua X' })).toBeNull()
  })
})

describe('empresa, CNPJ e estado (testes de 07/12)', () => {
  it('CNPJ ditado sem o 0001 ganha o 0001 quando os dígitos batem', async () => {
    const { documentoDaIA } = await import('./ia-chamado')
    expect(documentoDaIA('5516184550')).toBe('55161845000150')
    expect(documentoDaIA('55.161.845/0001-50')).toBe('55161845000150')
    expect(documentoDaIA('1234567890')).toBe('1234567890') // não bate: volta para a atendente corrigir
    expect(documentoDaIA('123')).toBeNull()
  })
  it('estado no lugar da cidade vira UF', async () => {
    const { ufDoEstado, normalizaSugestao } = await import('./ia-chamado')
    expect(ufDoEstado('Bahia')).toBe('BA')
    expect(ufDoEstado('ba')).toBe('BA')
    expect(ufDoEstado('Jequié')).toBeNull()
    const ctx = { praca: 'Rio de Janeiro', cidades: null, problemas: [], tecnicos: [], motivos: [] }
    const s = normalizaSugestao({ cidade: 'Bahia', cpf_cnpj: '5516184550', nome: 'Connect Digital LTDA' }, ctx)
    expect([s.cidade, s.uf, s.cpf, s.nome]).toEqual([null, 'BA', '55161845000150', 'Connect Digital LTDA'])
    expect(s.avisos.some((a) => a.includes('CPF'))).toBe(false)
    const rj = normalizaSugestao({ cidade: 'Rio de Janeiro' }, ctx)
    expect(rj.cidade).toBe('Rio de Janeiro')
  })
})

describe('teste de 07/12 (Jaguaquara)', () => {
  const ctx = { praca: 'Rio de Janeiro', cidades: null, problemas: ['Pia da cozinha', 'Ralo externo', 'Ralo do box', 'Outro'], tecnicos: [], motivos: [] }
  it('CNPJ com o 0001 mal ouvido ("0000") é consertado quando os dígitos batem', async () => {
    const { documentoDaIA } = await import('./ia-chamado')
    expect(documentoDaIA('55161845000050')).toBe('55161845000150')
    expect(documentoDaIA('55161845100050')).toBe('55161845000150')
  })
  it('serviço da lista dentro do texto: item na lista e o resto nas observações', async () => {
    const { normalizaSugestao, itemNoTexto } = await import('./ia-chamado')
    expect(itemNoTexto(ctx.problemas, 'rallo externo muito alagado')).toBe('Ralo externo')
    expect(itemNoTexto(ctx.problemas, 'ralo')).toBeNull()
    const s = normalizaSugestao({ problema_outro: 'rallo externo muito alagado' }, ctx)
    expect(s.problema).toBe('Ralo externo')
    expect(s.observacoes).toBe('Muito alagado')
    const s2 = normalizaSugestao({ problemas: ['Pia da cozinha'], problema_outro: 'vazamento no teto', observacoes: 'Tudo alagado' }, ctx)
    expect(s2.problema).toBe('Pia da cozinha, vazamento no teto')
    expect(s2.observacoes).toBe('Tudo alagado')
  })
  it('avisa quando o DDD é de um estado e a cidade de outro', async () => {
    const { normalizaSugestao } = await import('./ia-chamado')
    const s = normalizaSugestao({ telefone: '73999059858', cidade: 'Jacaraú', uf: 'PB' }, ctx)
    expect(s.avisos.some((a) => a.includes('DDD 73 (BA)'))).toBe(true)
    const ok = normalizaSugestao({ telefone: '73999059858', cidade: 'Jaguaquara', uf: 'BA' }, ctx)
    expect(ok.avisos.some((a) => a.includes('DDD'))).toBe(false)
  })
})
