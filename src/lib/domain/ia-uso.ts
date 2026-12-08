/**
 * Uso da IA: custo de cada chamada e comparação "o que a IA preencheu" x
 * "o que a atendente salvou".
 */

/** Preço por 1 milhão de tokens, em dólar (entrada inclui áudio; saída inclui o "raciocínio"). */
const PRECOS: Record<string, { entrada: number; saida: number }> = {
  'gemini-3.5-flash-lite': { entrada: 0.3, saida: 2.5 },
  'gemini-3.5-flash': { entrada: 0.6, saida: 5 },
}
const PRECO_PADRAO = PRECOS['gemini-3.5-flash-lite']

export function custoUsd(modelo: string | null | undefined, entrada: number, saida: number): number {
  const p = (modelo && PRECOS[modelo]) || PRECO_PADRAO
  return Math.round(((entrada * p.entrada + saida * p.saida) / 1_000_000) * 1e6) / 1e6
}

/** Dólar usado para mostrar em reais (o Google cobra em R$ pela cotação do dia). */
export const COTACAO_DOLAR = 5.7

export interface UsoGemini {
  modelo: string
  entrada: number
  saida: number
}

/** Lê o "usage" da Interactions API (saída = texto + raciocínio, que é cobrado igual). */
export function usoDaResposta(json: unknown, modelo: string): UsoGemini {
  const u = (json as { usage?: Record<string, unknown> } | null)?.usage ?? {}
  const n = (k: string) => (typeof u[k] === 'number' && Number.isFinite(u[k]) ? (u[k] as number) : 0)
  return { modelo, entrada: n('total_input_tokens'), saida: n('total_output_tokens') + n('total_thought_tokens') }
}

/** Campos do formulário num formato simples para comparar (texto ou null). */
export type Campos = Record<string, string | null>

export const ROTULOS_CHAMADO: Record<string, string> = {
  telefone: 'Telefone', nome: 'Nome', cpf: 'CPF/CNPJ', cep: 'CEP', logradouro: 'Rua', numero: 'Número',
  complemento: 'Complemento', bairro: 'Bairro', cidade: 'Cidade', uf: 'UF', referencia: 'Referência',
  zona: 'Zona', problema: 'Serviço', observacoes: 'Observações', canal: 'Canal', situacao: 'Situação',
  agendado: 'Agendamento', tecnico: 'Técnico', motivo: 'Motivo da recusa',
}

export const ROTULOS_OS: Record<string, string> = {
  servicos: 'Serviços', total: 'Total', desconto: 'Desconto', data: 'Data', tecnico: 'Técnico', dividido: 'Dividiu com',
  equipe: 'Equipe', pagamentos: 'Pagamento', garantia: 'Garantia', obs_pagamento: 'Obs. do pagamento',
}

/** Para comparar: sem acento, minúsculo, espaços únicos, sem pontuação solta. */
export function normalizaValor(v: string | null | undefined): string {
  return (v ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[.,;:()\-/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface Diferenca {
  campo: string
  ia: string | null
  final: string | null
}

/**
 * O que a atendente mudou depois da IA. "corrigidos": a IA pôs um valor e
 * ficou outro (ou foi apagado); "faltou": a IA deixou vazio e a atendente preencheu.
 */
export function comparaCampos(sugerido: Campos | null, final: Campos | null): { corrigidos: Diferenca[]; faltou: Diferenca[]; iguais: number } {
  const corrigidos: Diferenca[] = []
  const faltou: Diferenca[] = []
  let iguais = 0
  if (!sugerido || !final) return { corrigidos, faltou, iguais }
  for (const campo of new Set([...Object.keys(sugerido), ...Object.keys(final)])) {
    const ia = sugerido[campo] ?? null
    const fim = final[campo] ?? null
    const a = normalizaValor(ia)
    const b = normalizaValor(fim)
    if (a === b) { if (a) iguais++; continue }
    if (!a) faltou.push({ campo, ia, final: fim })
    else corrigidos.push({ campo, ia, final: fim })
  }
  return { corrigidos, faltou, iguais }
}

/** Limita o tamanho do que vai para o banco (só texto, 500 caracteres por campo, 40 campos). */
export function limpaCampos(v: unknown): Campos | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const out: Campos = {}
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
    if (!/^[a-z_]{1,30}$/.test(k)) continue
    out[k] = typeof x === 'string' && x.trim() ? x.trim().slice(0, 500) : null
  }
  return out
}

/** Uma linha da tabela ia_uso, como a tela do gestor usa. */
export interface LinhaUsoIA {
  id: string
  criado_em: string
  tipo: 'chamado' | 'os'
  origem: 'gravacao' | 'texto' | 'arquivo' | null
  ok: boolean
  erro: string | null
  segundos: number | null
  tokens_entrada: number
  tokens_saida: number
  custo_usd: number
  usuario_id: string
  usuario_nome: string | null
  chamado_id: string | null
  chamado_numero: string | null
  sugerido: Campos | null
  final: Campos | null
}

export interface PessoaUsoIA {
  id: string
  nome: string
  usos: number
  salvos: number
  custo: number
  /** campos que ficaram como a IA pôs / campos com algum valor (null sem chamado salvo) */
  acerto: number | null
}

export interface ResumoUsoIA {
  usos: number
  erros: number
  salvos: number
  custoUsd: number
  tokensEntrada: number
  tokensSaida: number
  porOrigem: Record<'gravacao' | 'texto' | 'arquivo', number>
  porTipo: Record<'chamado' | 'os', number>
  pessoas: PessoaUsoIA[]
  /** campo → vezes que a atendente corrigiu / completou (mais errados primeiro) */
  campos: { tipo: 'chamado' | 'os'; campo: string; corrigido: number; faltou: number }[]
  acerto: number | null
}

export function resumoUsoIA(linhas: LinhaUsoIA[]): ResumoUsoIA {
  const r: ResumoUsoIA = {
    usos: linhas.length, erros: 0, salvos: 0, custoUsd: 0, tokensEntrada: 0, tokensSaida: 0,
    porOrigem: { gravacao: 0, texto: 0, arquivo: 0 }, porTipo: { chamado: 0, os: 0 }, pessoas: [], campos: [], acerto: null,
  }
  const pessoas = new Map<string, PessoaUsoIA & { iguais: number; total: number }>()
  const campos = new Map<string, { tipo: 'chamado' | 'os'; campo: string; corrigido: number; faltou: number }>()
  let iguais = 0
  let total = 0
  for (const l of linhas) {
    if (!l.ok) r.erros++
    r.custoUsd += Number(l.custo_usd) || 0
    r.tokensEntrada += l.tokens_entrada
    r.tokensSaida += l.tokens_saida
    if (l.origem) r.porOrigem[l.origem]++
    r.porTipo[l.tipo]++
    const p = pessoas.get(l.usuario_id) ?? { id: l.usuario_id, nome: l.usuario_nome ?? '—', usos: 0, salvos: 0, custo: 0, acerto: null, iguais: 0, total: 0 }
    p.usos++
    p.custo += Number(l.custo_usd) || 0
    const conta = (campo: string, k: 'corrigido' | 'faltou') => {
      const chave = `${l.tipo}:${campo}`
      const c = campos.get(chave) ?? { tipo: l.tipo, campo, corrigido: 0, faltou: 0 }
      c[k]++
      campos.set(chave, c)
    }
    if (l.final) {
      r.salvos++
      p.salvos++
      const d = comparaCampos(l.sugerido, l.final)
      const n = d.iguais + d.corrigidos.length + d.faltou.length
      p.iguais += d.iguais
      p.total += n
      iguais += d.iguais
      total += n
      for (const x of d.corrigidos) conta(x.campo, 'corrigido')
      for (const x of d.faltou) conta(x.campo, 'faltou')
    }
    pessoas.set(l.usuario_id, p)
  }
  r.custoUsd = Math.round(r.custoUsd * 1e6) / 1e6
  r.acerto = total ? iguais / total : null
  r.pessoas = [...pessoas.values()]
    .map(({ iguais: i, total: t, ...p }) => ({ ...p, acerto: t ? i / t : null }))
    .sort((a, b) => b.usos - a.usos)
  r.campos = [...campos.values()].sort((a, b) => b.corrigido + b.faltou - (a.corrigido + a.faltou))
  return r
}
