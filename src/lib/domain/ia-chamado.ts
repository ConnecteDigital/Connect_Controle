import { documentoValido } from './documento'

/**
 * IA (Gemini) que lê um áudio da atendente ou a conversa colada do WhatsApp
 * e sugere o preenchimento do Novo chamado. Ela só SUGERE: a atendente
 * confere e salva. Aqui fica o que é puro (prompt, esquema, limpeza da
 * resposta) para dar para testar sem chamar o Google.
 */

export type SituacaoIA = 'chamado' | 'orcamento' | 'agendado' | 'aprovado' | 'recusado'
const SITUACOES_IA: SituacaoIA[] = ['chamado', 'orcamento', 'agendado', 'aprovado', 'recusado']

/** O que o formulário manda junto (nomes, não ids: a IA só enxerga nomes). */
export interface ContextoIA {
  praca: string
  marca: string
  cidades: string[] | null
  problemas: string[]
  tecnicos: string[]
  motivos: string[]
  /** zonas da base (Rio: Zona Sul, Norte…) */
  zonas?: string[]
}

/** Resposta crua da IA (tudo opcional: ela pode não ter ouvido). */
export interface RespostaIA {
  nome?: string | null
  telefone?: string | null
  cep?: string | null
  logradouro?: string | null
  numero?: string | null
  complemento?: string | null
  bairro?: string | null
  cidade?: string | null
  uf?: string | null
  referencia?: string | null
  problemas?: string[] | null
  problema_outro?: string | null
  situacao?: string | null
  agendado_data?: string | null
  agendado_hora?: string | null
  tecnico?: string | null
  motivo_recusa?: string | null
  canal?: string | null
  observacoes?: string | null
  praca_mencionada?: string | null
  zona?: string | null
  cpf_cnpj?: string | null
  resumo?: string | null
}

export const LIMITE_TEXTO_IA = 8000
export const LIMITE_AUDIO_SEG = 90
export const LIMITE_AUDIO_BYTES = 4 * 1024 * 1024

const s = (descricao: string) => ({ type: 'string', description: descricao })

/** JSON Schema da resposta (response_format da Interactions API). Nada é obrigatório: o que não foi dito fica de fora. */
export const ESQUEMA_IA = {
  type: 'object',
  properties: {
    nome: s('nome do cliente: a pessoa OU a empresa (razão social completa, ex.: "Connect Digital LTDA")'),
    telefone: s('telefone/WhatsApp do cliente, só dígitos com DDD'),
    cep: s('CEP, só dígitos'),
    logradouro: s('rua/avenida, sem o número'),
    numero: s('número da casa/prédio'),
    complemento: s('apartamento, bloco, casa, lote, quadra'),
    bairro: s('bairro'),
    cidade: s('cidade'),
    uf: s('sigla do estado, 2 letras'),
    referencia: s('ponto de referência'),
    problemas: { type: 'array', items: { type: 'string' }, description: 'itens EXATOS da lista de problemas' },
    problema_outro: s('problema que não está na lista, em poucas palavras'),
    situacao: { type: 'string', enum: SITUACOES_IA, description: 'situação do chamado' },
    agendado_data: s('data da visita, AAAA-MM-DD'),
    agendado_hora: s('hora da visita, HH:MM (24h)'),
    tecnico: s('nome EXATO do técnico da lista'),
    motivo_recusa: s('nome EXATO do motivo da lista, se não fechou'),
    canal: { type: 'string', enum: ['whatsapp', 'ligacao'], description: 'só se foi DITO como o cliente entrou em contato ("ligou", "pelo WhatsApp")' },
    observacoes: s('detalhes úteis para o técnico que não couberam nos outros campos'),
    praca_mencionada: s('cidade/região que o cliente falou, se for diferente da base'),
    zona: s('nome EXATO da zona da lista, se foi dita (ex.: "zona oeste" = Zona Oeste)'),
    cpf_cnpj: s('CPF (11 dígitos) ou CNPJ (14 dígitos) do cliente, só dígitos'),
    resumo: s('uma frase curta resumindo o pedido'),
  },
}

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

export function diaDaSemana(data: string): string {
  const [y, m, d] = data.split('-').map(Number)
  return DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
}

const lista = (xs: string[]) => (xs.length ? xs.map((x) => `- ${x}`).join('\n') : '(nenhum)')

/** Instrução de sistema: quem é a IA, o que tem em cada lista, as regras. */
export function instrucaoIA(ctx: ContextoIA, hoje: string, hora: string): string {
  return `Você ajuda a atendente de uma desentupidora (${ctx.marca}) a preencher um chamado.
Você recebe um áudio da atendente ditando o chamado OU a conversa do WhatsApp com o cliente, e devolve os campos em JSON.

Hoje é ${diaDaSemana(hoje)}, ${hoje}, agora são ${hora} (horário de Brasília).
Base (praça) atual: ${ctx.praca}.${ctx.cidades?.length ? `\nCidades atendidas por essa base: ${ctx.cidades.join(', ')}.` : ''}

Lista de problemas (use os nomes EXATOS; pode marcar mais de um):
${lista(ctx.problemas)}

Técnicos desta base (use o nome EXATO):
${lista(ctx.tecnicos)}

Motivos de recusa (use o nome EXATO):
${lista(ctx.motivos)}
${ctx.zonas?.length ? `\nZonas desta base (use o nome EXATO):\n${lista(ctx.zonas)}\n` : ''}
Regras:
- Preencha só o que foi dito. Não invente nada. O que não foi dito fica de fora do JSON.
- Situação: "agendado" se marcou dia/hora da visita; "aprovado" se o cliente fechou o serviço e ele já vai ser feito; "orcamento" se só pediu preço; "recusado" se não fechou (escolha o motivo); senão "chamado".
- Datas relativas ("amanhã", "sexta", "depois de amanhã") viram AAAA-MM-DD a partir de hoje. "De manhã" sem hora = 09:00; "à tarde" = 14:00; "à noite" = 19:00.
- Telefone e CEP só com dígitos. Número por extenso vira algarismo ("quinze" = 15).
- Telefone: escreva EXATAMENTE os dígitos ditos, na ordem. NUNCA acrescente DDD que não foi falado e nunca deduza o DDD pela cidade ou pela base. Os 2 primeiros dígitos de um número de 10 ou 11 dígitos já são o DDD.
- Horário relativo ("daqui a 3 horas", "em meia hora") vira hora cheia arredondada para o múltiplo de 15 minutos mais próximo.
- Endereço: separe rua, número, complemento e bairro. Não repita o número dentro da rua. Escreva nomes de rua, bairro e cidade como foram ditos: não acrescente palavras (se disse "Rua Prefeito Andrade", não escreva "Rua Prefeito João Andrade").
- Estado (uf): use o estado que foi DITO. Nunca troque o estado para combinar com a cidade que você entendeu. Se a cidade que você entendeu não existe nesse estado, escreva a cidade mais parecida com o som que existe NESSE estado.
- Canal: só preencha se foi dito como o cliente entrou em contato ("ligou", "chamou no WhatsApp"). A atendente gravando o áudio NÃO quer dizer que foi ligação.
- Serviço: se o que foi dito bate com um item da lista, mesmo com outras palavras junto ("ralo externo muito alagado" = Ralo externo), use o item da lista em problemas e o detalhe ("muito alagado") vai nas observações. problema_outro é só para o que NÃO está na lista.
- Problema fora da lista vai em problema_outro (curto).
- Nas observações, só o que ajuda o técnico (ex.: "cliente só está em casa depois das 14h", "já tentou soda cáustica"). Sem repetir o que já está nos outros campos.
- praca_mencionada só quando foi dita EXPLICITAMENTE uma cidade ou estado de fora da base. Zona (sul, norte, oeste, baixada) e bairro NÃO são praça.
- Zona: se falou "zona sul", "zona norte", "zona oeste" ou "baixada", preencha zona com o nome da lista.
- Nome: o cliente pode ser uma pessoa ou uma EMPRESA. "O nome é...", "o cliente é...", "a empresa é...", "é da empresa..." indicam o nome. Empresa vai com o nome completo como foi dito, com LTDA, ME, EIRELI, S/A etc. (ex.: "Connect Digital LTDA"). Se falou a empresa e também a pessoa de contato, nome = empresa e o contato vai nas observações ("falar com Fulano").
- CPF/CNPJ: se foi dito, junte TODOS os dígitos ditos, na ordem, mesmo ditados em pedaços. Ignore "ponto", "barra", "traço", "hífen" (no áudio "barra" pode aparecer como "contra" ou "para"). "zero zero zero um" = 0001. CPF tem 11 dígitos; CNPJ tem 14 (quase sempre com 0001 depois da barra). Não invente dígito que não foi dito.
- Cidade: só preencha se foi dita. Não deduza. Estado (Bahia, Rio de Janeiro, Mato Grosso, BA, RJ...) NÃO é cidade: vai em uf, com a sigla.
- Se for uma conversa do WhatsApp, quem fala é o cliente e a atendente; pegue os dados do cliente.`
}

const ESTADOS: Record<string, string> = {
  acre: 'AC', alagoas: 'AL', amapa: 'AP', amazonas: 'AM', bahia: 'BA', ceara: 'CE', 'distrito federal': 'DF',
  'espirito santo': 'ES', goias: 'GO', maranhao: 'MA', 'mato grosso': 'MT', 'mato grosso do sul': 'MS',
  'minas gerais': 'MG', para: 'PA', paraiba: 'PB', parana: 'PR', pernambuco: 'PE', piaui: 'PI',
  'rio de janeiro': 'RJ', 'rio grande do norte': 'RN', 'rio grande do sul': 'RS', rondonia: 'RO', roraima: 'RR',
  'santa catarina': 'SC', 'sao paulo': 'SP', sergipe: 'SE', tocantins: 'TO',
}
const UF_DO_DDD: Record<string, string> = Object.fromEntries(Object.entries({
  SP: '11 12 13 14 15 16 17 18 19', RJ: '21 22 24', ES: '27 28', MG: '31 32 33 34 35 37 38', PR: '41 42 43 44 45 46',
  SC: '47 48 49', RS: '51 53 54 55', DF: '61', GO: '62 64', TO: '63', MT: '65 66', MS: '67', AC: '68', RO: '69',
  BA: '71 73 74 75 77', SE: '79', PE: '81 87', AL: '82', PB: '83', RN: '84', CE: '85 88', PI: '86 89',
  PA: '91 93 94', AM: '92 97', RR: '95', AP: '96', MA: '98 99',
}).flatMap(([uf, ddds]) => ddds.split(' ').map((d) => [d, uf])))

/** Estados cujo nome também é o da capital: "Rio de Janeiro" dito como cidade continua cidade. */
const CAPITAL_MESMO_NOME = new Set(['RJ', 'SP'])

/** "Bahia", "BA", "estado da Bahia" → "BA"; senão null. */
export function ufDoEstado(v: string): string | null {
  const t = semAcento(v).replace(/^(estado d[aoe] |d[aoe] )/, '').trim()
  if (/^[a-z]{2}$/.test(t)) return Object.values(ESTADOS).includes(t.toUpperCase()) ? t.toUpperCase() : null
  return ESTADOS[t] ?? null
}

/**
 * CPF/CNPJ que a IA ouviu → só dígitos. CNPJ ditado sem o "0001" (10 dígitos)
 * ganha o 0001 se aí os dígitos verificadores batem. Número errado volta
 * assim mesmo, para a atendente ver e corrigir.
 */
export function documentoDaIA(v: string | null): string | null {
  const d = v?.replace(/\D/g, '') ?? ''
  if (d.length < 8 || d.length > 14) return null
  if (d.length === 10 || (d.length === 14 && !documentoValido(d))) {
    // CNPJ de matriz: raiz (8) + 0001 + verificadores (2); "1000", "0000" etc. são o 0001 mal ouvido
    const cnpj = `${d.slice(0, 8)}0001${d.slice(-2)}`
    if (documentoValido(cnpj)) return cnpj
  }
  return d
}

/** Sem acento e sem letra repetida ("rallo" = "ralo"), para achar item da lista dentro de um texto. */
const solto = (t: string) => semAcento(t).replace(/[^a-z0-9 ]/g, ' ').replace(/(.)\1+/g, '$1').replace(/\s+/g, ' ').trim()

/** Item da lista que aparece dentro do texto (o mais comprido); "Outro" não conta. */
export function itemNoTexto(itens: string[], t: string): string | null {
  const alvo = ` ${solto(t)} `
  return itens
    .filter((x) => solto(x) !== 'outro' && alvo.includes(` ${solto(x)} `))
    .sort((a, b) => b.length - a.length)[0] ?? null
}

/** O que sobra do texto tirando o item ("rallo externo muito alagado" − Ralo externo = "muito alagado"). */
function restoDoTexto(t: string, item: string): string | null {
  const palavras = new Set(solto(item).split(' '))
  const resto = t.split(/\s+/).filter((w) => !palavras.has(solto(w))).join(' ').replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '')
  return resto.length >= 3 ? resto : null
}

function juntaObs(obs: string | null, extras: string[]): string | null {
  const novos = extras.filter((x) => !obs || !semAcento(obs).includes(semAcento(x)))
  if (!novos.length) return obs
  const txt = novos.map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join('. ')
  return obs ? `${obs}. ${txt}` : txt
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

function texto(v: unknown, max = 200): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  if (!t || /^(null|n\/a|nao informado|não informado|-)$/i.test(t)) return null
  return t.slice(0, max)
}

/** Acha pelo nome: igual (sem acento) ou, se só um bate, pelo primeiro nome. */
export function achaPorNome<T extends { nome: string }>(itens: T[], nome: string | null): T | null {
  if (!nome) return null
  const alvo = semAcento(nome)
  const igual = itens.find((i) => semAcento(i.nome) === alvo)
  if (igual) return igual
  const contem = itens.filter((i) => semAcento(i.nome).includes(alvo) || alvo.includes(semAcento(i.nome)))
  if (contem.length === 1) return contem[0]
  const primeiro = alvo.split(' ')[0]
  const peloPrimeiro = itens.filter((i) => semAcento(i.nome).split(' ')[0] === primeiro)
  return peloPrimeiro.length === 1 ? peloPrimeiro[0] : null
}

function dataValida(v: string | null): string | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  const [y, m, d] = v.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? v : null
}

function horaValida(v: string | null): string | null {
  const m = v?.match(/^(\d{1,2})[:h](\d{2})?/)
  if (!m) return null
  const h = Number(m[1]), min = Number(m[2] ?? 0)
  return h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null
}

/**
 * Telefone que a IA devolveu → dígitos com DDD. Se ela grudou um DDD a mais
 * na frente (ex.: 21 + 73 99905-9858), fica com o número de verdade (o final).
 */
export function telefoneDaIA(v: string | null): { tel: string | null; semDdd: boolean } {
  let d = (v ?? '').replace(/\D/g, '').replace(/^0+/, '')
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2)
  if (d.length > 11) d = d[d.length - 9] === '9' ? d.slice(-11) : d.slice(-10)
  if (d.length < 8) return { tel: null, semDdd: false }
  return { tel: d, semDdd: d.length <= 9 }
}

export interface SugestaoIA {
  cpf: string | null
  /** a cidade não foi dita: o sistema deduziu pela base/zona */
  cidadeDeduzida: boolean
  nome: string | null
  telefone: string | null
  cep: string | null
  logradouro: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  referencia: string | null
  observacoes: string | null
  /** "Pia da cozinha, Vaso sanitário" (já no formato do campo problema) */
  problema: string | null
  situacao: SituacaoIA | null
  agData: string | null
  agHora: string | null
  tecnicoId: string | null
  motivoId: string | null
  regiaoId: string | null
  canal: 'whatsapp' | 'ligacao' | null
  resumo: string | null
  /** o que a atendente precisa olhar com atenção */
  avisos: string[]
  /** quantos campos vieram preenchidos */
  preenchidos: number
}

/** Limpa a resposta da IA e troca nomes por ids do formulário. */
export function normalizaSugestao(r: RespostaIA, ctx: {
  praca: string
  cidades: string[] | null
  problemas: string[]
  tecnicos: { id: string; nome: string }[]
  motivos: { id: string; nome: string }[]
  zonas?: { id: string; nome: string }[]
  /** todas as cidades da base (para deduzir a cidade quando não foi dita) */
  cidadesBase?: string[]
}): SugestaoIA {
  const avisos: string[] = []

  const probs: string[] = []
  const detalhes: string[] = []
  // "rallo externo muito alagado" → "Ralo externo" da lista + "muito alagado" nas observações
  const doTexto = (t: string) => {
    const item = itemNoTexto(ctx.problemas, t)
    if (!item) { if (!probs.some((p) => semAcento(p) === semAcento(t))) probs.push(t); return }
    if (!probs.includes(item)) probs.push(item)
    const resto = restoDoTexto(t, item)
    if (resto) detalhes.push(resto)
  }
  for (const p of Array.isArray(r.problemas) ? r.problemas : []) {
    const achou = ctx.problemas.find((x) => semAcento(x) === semAcento(String(p)))
    if (achou && !probs.includes(achou)) probs.push(achou)
    else if (!achou && texto(p)) doTexto(texto(p, 60)!)
  }
  const outro = texto(r.problema_outro, 80)
  if (outro) doTexto(outro)

  const situacao = SITUACOES_IA.includes(r.situacao as SituacaoIA) ? (r.situacao as SituacaoIA) : null
  const agData = dataValida(texto(r.agendado_data, 10))
  const agHora = horaValida(texto(r.agendado_hora, 5))
  if (situacao === 'agendado' && !agData) avisos.push('A IA entendeu que é agendado, mas não pegou a data. Preencha a data.')

  const nomeTec = texto(r.tecnico, 60)
  const tec = achaPorNome(ctx.tecnicos, nomeTec)
  if (nomeTec && !tec) avisos.push(`Técnico "${nomeTec}" não está na lista desta base. Escolha o técnico.`)

  const nomeMotivo = texto(r.motivo_recusa, 80)
  const motivo = achaPorNome(ctx.motivos, nomeMotivo)
  if (situacao === 'recusado' && !motivo) avisos.push('Não fechou: escolha o motivo da recusa.')

  // zona: o que a IA marcou ou, se ela esqueceu, "zona oeste" escrito em algum campo
  const semZona = (x: string) => x.replace(/^zona /i, '')
  const nomeZona = texto(r.zona, 40)
  let zona = ctx.zonas?.length && nomeZona
    ? achaPorNome(ctx.zonas, nomeZona) ?? achaPorNome(ctx.zonas.map((z) => ({ ...z, nome: semZona(z.nome) })), semZona(nomeZona))
    : null
  if (!zona && ctx.zonas?.length) {
    const tudo = semAcento([r.praca_mencionada, r.bairro, r.referencia, r.observacoes, r.resumo].filter((x) => typeof x === 'string').join(' | '))
    zona = ctx.zonas.find((z) => tudo.includes(semAcento(z.nome))) ?? null
  }

  // cidade: só a dita; se não foi, deduz quando é óbvio (base de uma cidade só, ou zona da capital)
  let cidade = texto(r.cidade, 80)
  // estado no lugar da cidade ("Bahia"): vira UF. "Rio de Janeiro"/"São Paulo" também são cidade, ficam.
  const ufDaCidade = cidade ? ufDoEstado(cidade) : null
  if (ufDaCidade && !CAPITAL_MESMO_NOME.has(ufDaCidade)) cidade = null
  let cidadeDeduzida = false
  const base = ctx.cidadesBase ?? []
  if (!cidade && base.length === 1) { cidade = base[0]; cidadeDeduzida = true }
  else if (!cidade && zona && /^zona /i.test(zona.nome) && base.some((c) => semAcento(c) === semAcento(ctx.praca))) { cidade = ctx.praca; cidadeDeduzida = true }

  const mencionada = texto(r.praca_mencionada, 80)
  const ehZonaOuBairro = (m: string) => (ctx.zonas ?? []).some((z) => semAcento(semZona(z.nome)) === semAcento(semZona(m))) || (!!r.bairro && semAcento(String(r.bairro)) === semAcento(m))
  const foraDaBase = (c: string | null) => !!c && !!ctx.cidades?.length && !ctx.cidades.some((x) => semAcento(x) === semAcento(c))
  if (mencionada && !ehZonaOuBairro(mencionada) && semAcento(mencionada) !== semAcento(ctx.praca) && (foraDaBase(mencionada) || !ctx.cidades?.length)) {
    avisos.push(`O cliente falou de "${mencionada}". Confira se a base certa é ${ctx.praca}.`)
  } else if (foraDaBase(cidade)) {
    avisos.push(`A cidade "${cidade}" não é desta base (${ctx.praca}). Confira a base.`)
  }
  if (!cidade && texto(r.logradouro)) avisos.push('A cidade não foi dita: escolha a cidade para o sistema achar o CEP.')

  const fone = telefoneDaIA(texto(r.telefone, 30))
  if (fone.semDdd) avisos.push('O telefone veio sem DDD. Confira o número.')

  const cpf = documentoDaIA(texto(r.cpf_cnpj, 40))
  if (cpf && !documentoValido(cpf)) avisos.push('O CPF/CNPJ que a IA ouviu não confere. Confira os números.')

  const dig = (v: unknown, max: number) => (texto(v)?.replace(/\D/g, '').slice(0, max) || null)
  const cep = dig(r.cep, 8)
  const ufDita = texto(r.uf, 40)
  const uf = (ufDita && ufDoEstado(ufDita)) ?? ufDaCidade ?? null
  // DDD de um estado e cidade em outro: a IA pode ter ouvido a cidade errada
  const ufFone = fone.tel && !fone.semDdd ? UF_DO_DDD[fone.tel.slice(0, 2)] : undefined
  if (uf && ufFone && uf !== ufFone && !(ufFone === 'DF' && uf === 'GO')) {
    avisos.push(`O telefone é DDD ${fone.tel!.slice(0, 2)} (${ufFone}), mas a cidade ficou em ${uf}${cidade ? ` (${cidade})` : ''}. Confira a cidade.`)
  }

  const sug: SugestaoIA = {
    cpf,
    cidadeDeduzida,
    nome: texto(r.nome, 120),
    telefone: fone.tel,
    cep: cep && cep.length === 8 ? cep : null,
    logradouro: texto(r.logradouro, 160),
    numero: texto(r.numero, 20),
    complemento: texto(r.complemento, 80),
    bairro: texto(r.bairro, 80),
    cidade,
    uf: uf && /^[A-Z]{2}$/.test(uf) ? uf : null,
    referencia: texto(r.referencia, 160),
    observacoes: juntaObs(texto(r.observacoes, 600), detalhes),
    problema: probs.length ? probs.join(', ') : null,
    situacao,
    agData,
    agHora,
    tecnicoId: tec?.id ?? null,
    motivoId: motivo?.id ?? null,
    regiaoId: zona?.id ?? null,
    canal: r.canal === 'whatsapp' || r.canal === 'ligacao' ? r.canal : null,
    resumo: texto(r.resumo, 200),
    avisos,
    preenchidos: 0,
  }
  sug.preenchidos = (['nome', 'telefone', 'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'referencia', 'observacoes', 'problema', 'agData', 'tecnicoId', 'motivoId', 'regiaoId', 'cpf'] as const)
    .filter((k) => sug[k]).length
  return sug
}

/** Tira o JSON da resposta da Interactions API (steps → model_output → text). */
export function textoDaResposta(json: unknown): { ok: true; dados: RespostaIA } | { ok: false; erro: string } {
  type Parte = { type?: string; text?: string }
  const j = json as { status?: string; output_text?: string; steps?: { type?: string; content?: Parte[] }[] }
  if (j?.status && j.status !== 'completed') return { ok: false, erro: 'A IA não terminou de responder. Tente de novo.' }
  const bruto = (typeof j?.output_text === 'string' ? j.output_text : (j?.steps ?? [])
    .filter((st) => st.type === 'model_output')
    .flatMap((st) => st.content ?? [])
    .filter((c) => c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('')).trim()
  if (!bruto) return { ok: false, erro: 'A IA não respondeu nada. Tente de novo.' }
  try {
    const limpo = bruto.replace(/^```(?:json)?\s*/i, '').replace(/```$/, '')
    const dados = JSON.parse(limpo)
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) throw new Error('formato')
    return { ok: true, dados: dados as RespostaIA }
  } catch {
    return { ok: false, erro: 'A IA respondeu num formato estranho. Tente de novo.' }
  }
}
