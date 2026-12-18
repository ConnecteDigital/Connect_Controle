/**
 * IA que lê o áudio/mensagem do técnico (vindo do grupo do WhatsApp) e sugere
 * a OS: serviços do catálogo, metros, valores, pagamento, técnico e equipe.
 * Só SUGERE: a atendente confere e clica em Finalizar OS.
 */
import { achaPorNome, diaDaSemana } from './ia-chamado'
import type { MetodoPagamento } from '../types'

export interface ContextoOS {
  /** catálogo: nome + campos que o serviço pede (local, equipamento) */
  servicos: { nome: string; campos: string[] }[]
  tecnicos: string[]
  equipamentos: string[]
  problema: string | null
  cliente: string | null
  dataPrevista: string | null
}

export interface RespostaOS {
  servicos?: {
    servico?: string | null
    descricao_livre?: string | null
    local?: string | null
    equipamento?: string | null
    por_metro?: boolean | null
    metros?: number | null
    valor?: number | null
  }[] | null
  taxa_visita?: number | null
  data_execucao?: string | null
  tecnico?: string | null
  equipe?: string[] | null
  desconto?: number | null
  pagamentos?: { metodo?: string | null; valor?: number | null; parcelas?: number | null; a_receber?: boolean | null; vencimento?: string | null }[] | null
  garantia?: string | null
  obs_pagamento?: string | null
  resumo?: string | null
}

const s = (d: string) => ({ type: 'string', description: d })
const n = (d: string) => ({ type: 'number', description: d })
const METODOS: MetodoPagamento[] = ['pix', 'dinheiro', 'cartao_credito', 'cartao_debito', 'boleto', 'link_pagamento']

export const ESQUEMA_OS = {
  type: 'object',
  properties: {
    servicos: {
      type: 'array',
      description: 'cada serviço feito',
      items: {
        type: 'object',
        properties: {
          servico: s('nome EXATO do serviço do catálogo'),
          descricao_livre: s('se não houver no catálogo: o que foi feito, curto'),
          local: s('tubulação/local (ex.: pia da cozinha, ramal do banheiro)'),
          equipamento: s('equipamento usado, nome EXATO da lista'),
          por_metro: { type: 'boolean', description: 'true se foi cobrado por metro' },
          metros: n('quantos metros (só se por metro)'),
          valor: n('valor em reais: total do serviço, ou o valor do METRO se for por metro'),
        },
      },
    },
    taxa_visita: n('taxa de visita/deslocamento cobrada à parte, em reais'),
    data_execucao: s('data do serviço, AAAA-MM-DD'),
    tecnico: s('nome EXATO do técnico responsável'),
    equipe: { type: 'array', items: { type: 'string' }, description: 'outros técnicos/ajudantes que foram (nomes)' },
    desconto: n('desconto em reais'),
    pagamentos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          metodo: { type: 'string', enum: METODOS },
          valor: n('valor em reais'),
          parcelas: n('parcelas, se cartão de crédito parcelado'),
          a_receber: { type: 'boolean', description: 'true se o cliente ainda vai pagar (não pagou na hora)' },
          vencimento: s('quando vai pagar, AAAA-MM-DD'),
        },
      },
    },
    garantia: s('garantia dada, ex.: "90 dias"'),
    obs_pagamento: s('detalhe do pagamento que ajude o financeiro'),
    resumo: s('uma frase curta do que foi feito e cobrado'),
  },
}

const lista = (xs: string[]) => (xs.length ? xs.map((x) => `- ${x}`).join('\n') : '(nenhum)')

export function instrucaoOS(ctx: ContextoOS, hoje: string): string {
  const cat = ctx.servicos.map((x) => `- ${x.nome}${x.campos.length ? ` (pede: ${x.campos.join(', ')})` : ''}`).join('\n')
  return `Você ajuda a atendente de uma desentupidora a fechar a ordem de serviço (OS).
Você recebe o áudio ou a mensagem que o TÉCNICO mandou no grupo do WhatsApp depois do serviço (ou a atendente ditando) e devolve a OS em JSON.

Hoje é ${diaDaSemana(hoje)}, ${hoje}.${ctx.dataPrevista ? ` A visita estava marcada para ${ctx.dataPrevista}.` : ''}
${ctx.cliente ? `Cliente: ${ctx.cliente}.` : ''}${ctx.problema ? ` Problema informado na abertura: ${ctx.problema}.` : ''}

Catálogo de serviços (use o nome EXATO):
${cat || '(vazio)'}

Equipamentos (use o nome EXATO): ${ctx.equipamentos.join(', ')}

Técnicos (use o nome EXATO):
${lista(ctx.tecnicos)}

Regras:
- Preencha só o que foi dito. Não invente valores. O que não foi dito fica de fora do JSON.
- Valores em reais como número (450 = R$ 450,00; "quatrocentos e cinquenta" = 450; "1.200" = 1200).
- Desentupir/desobstruir com máquina (roto rooter, mola, máquina) = "Desobstrução". Hidrojato = "Hidrojateamento" (ou equipamento "Hidrojateamento" na Desobstrução, se ele falou que desentupiu com hidrojato).
- Se cobrou por metro ("5 metros a 80 o metro"), por_metro = true, metros = 5, valor = 80 (valor do METRO).
- Taxa de visita/deslocamento cobrada à parte vai em taxa_visita.
- Pagamento: "pix", "dinheiro", "cartao_credito" (crédito na maquininha, parcelado), "cartao_debito", "boleto", "link_pagamento" (link de pagamento enviado ao cliente, cartão de crédito em até 12x). Se o cliente vai pagar depois, a_receber = true e o vencimento se foi dito.
- Se ele falou só o total pago sem dizer a forma, não invente a forma.
- "Fui eu e o Fulano" = técnico responsável é quem mandou a mensagem (se der para saber) e o Fulano vai na equipe.
- Data: se não falou, use a data da visita marcada; "ontem" e dias da semana viram AAAA-MM-DD.`
}

function texto(v: unknown, max = 200): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t && !/^(null|-)$/i.test(t) ? t.slice(0, max) : null
}
function valor(v: unknown): number | null {
  const x = typeof v === 'string' ? Number(v.replace(/\./g, '').replace(',', '.')) : typeof v === 'number' ? v : NaN
  return Number.isFinite(x) && x > 0 && x < 1_000_000 ? Math.round(x * 100) / 100 : null
}
function data(v: unknown): string | null {
  const t = texto(v, 10)
  if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return null
  const [y, m, d] = t.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? t : null
}

export interface ItemSugerido {
  servicoId: string | null
  /** quando não achou no catálogo (ou taxa) */
  descricao: string | null
  local: string | null
  equipamento: string | null
  porMetro: boolean
  metros: number | null
  valor: number | null
}

export interface SugestaoOS {
  itens: ItemSugerido[]
  data: string | null
  tecnicoId: string | null
  equipe: string[]
  desconto: number | null
  pagamentos: { metodo: MetodoPagamento; valor: number; parcelas: number; pendente: boolean; vencimento: string }[]
  garantia: string | null
  obsPagamento: string | null
  resumo: string | null
  avisos: string[]
  preenchidos: number
}

export function normalizaOS(r: RespostaOS, ctx: {
  servicos: { id: string; nome: string }[]
  tecnicos: { id: string; nome: string }[]
  equipamentos: string[]
}): SugestaoOS {
  const avisos: string[] = []
  const itens: ItemSugerido[] = []
  for (const x of Array.isArray(r.servicos) ? r.servicos.slice(0, 10) : []) {
    const nomeSv = texto(x?.servico, 80)
    const sv = achaPorNome(ctx.servicos.map((c) => ({ ...c, nome: c.nome.replace(/\s*\(valor fechado\)\s*/i, '') })), nomeSv)
    const livre = texto(x?.descricao_livre, 200)
    if (!sv && !livre && !nomeSv) continue
    const porMetro = x?.por_metro === true
    const metros = porMetro ? valor(x?.metros) : null
    const v = valor(x?.valor)
    const eq = texto(x?.equipamento, 60)
    const eqCerto = eq ? ctx.equipamentos.find((e) => e.toLowerCase() === eq.toLowerCase()) ?? eq : null
    itens.push({ servicoId: sv?.id ?? null, descricao: sv ? null : (livre ?? nomeSv), local: texto(x?.local, 80), equipamento: eqCerto, porMetro, metros, valor: v })
    if (!v) avisos.push(`Faltou o valor de "${sv?.nome ?? livre ?? nomeSv}".`)
    if (porMetro && !metros) avisos.push(`"${sv?.nome ?? livre}" é por metro, mas não veio quantos metros.`)
  }
  const taxa = valor(r.taxa_visita)
  if (taxa) itens.push({ servicoId: null, descricao: 'Taxa de visita técnica / deslocamento', local: null, equipamento: null, porMetro: false, metros: null, valor: taxa })

  const nomeTec = texto(r.tecnico, 60)
  const tec = achaPorNome(ctx.tecnicos, nomeTec)
  if (nomeTec && !tec) avisos.push(`Técnico "${nomeTec}" não está na lista. Escolha o técnico.`)
  const equipe = (Array.isArray(r.equipe) ? r.equipe : [])
    .map((e) => texto(e, 60)).filter((e): e is string => !!e)
    .map((e) => achaPorNome(ctx.tecnicos, e)?.nome ?? e)
    .filter((e, i, l) => e !== tec?.nome && l.indexOf(e) === i)

  const pagamentos: SugestaoOS['pagamentos'] = []
  for (const p of Array.isArray(r.pagamentos) ? r.pagamentos.slice(0, 6) : []) {
    const v = valor(p?.valor)
    if (!v || !METODOS.includes(p?.metodo as MetodoPagamento)) continue
    const pendente = p?.a_receber === true
    const venc = data(p?.vencimento)
    if (pendente && !venc) avisos.push('Tem pagamento a receber sem data de vencimento. Preencha o vencimento.')
    pagamentos.push({ metodo: p!.metodo as MetodoPagamento, valor: v, parcelas: Math.min(Math.max(Math.round(Number(p?.parcelas) || 1), 1), p?.metodo === 'link_pagamento' ? 12 : 24), pendente, vencimento: venc ?? '' })
  }

  // pagamento × total dos serviços (só quando todos os valores vieram)
  if (pagamentos.length && itens.length && itens.every((i) => i.valor && (!i.porMetro || i.metros))) {
    const total = itens.reduce((s, i) => s + (i.porMetro ? (i.metros ?? 0) * (i.valor ?? 0) : (i.valor ?? 0)), 0) - (valor(r.desconto) ?? 0)
    const pago = pagamentos.reduce((s, p) => s + p.valor, 0)
    const brl = (x: number) => x.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
    if (Math.abs(total - pago) > 0.5) avisos.push(`O pagamento (${brl(pago)}) não bate com o total dos serviços (${brl(total)}). Confira.`)
  }

  const sug: SugestaoOS = {
    itens,
    data: data(r.data_execucao),
    tecnicoId: tec?.id ?? null,
    equipe,
    desconto: valor(r.desconto),
    pagamentos,
    garantia: texto(r.garantia, 40),
    obsPagamento: texto(r.obs_pagamento, 200),
    resumo: texto(r.resumo, 200),
    avisos,
    preenchidos: 0,
  }
  sug.preenchidos = itens.length + pagamentos.length + [sug.data, sug.tecnicoId, sug.desconto, sug.garantia].filter(Boolean).length + (equipe.length ? 1 : 0)
  return sug
}
