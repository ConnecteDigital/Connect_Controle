import { formataDinheiro } from './dinheiro'

/**
 * Preenche um modelo com {campos}. Campos vazios viram "" e espaços/vírgulas
 * sobrando são limpos, para o texto não ficar "tubulação , mediante".
 */
export function preencheModelo(modelo: string, valores: Record<string, string | number | null | undefined>): string {
  const texto = modelo.replace(/\{(\w+)\}/g, (_, chave: string) => {
    const v = valores[chave]
    return v === null || v === undefined ? '' : String(v)
  })
  return texto
    .replace(/[ \t]+/g, ' ')
    .replace(/ +([,.])/g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/\n[ \t]+/g, '\n')
    .trim()
}

/** Lista de {campos} usados num modelo, na ordem em que aparecem. */
export function camposDoModelo(modelo: string): string[] {
  const vistos = new Set<string>()
  for (const m of modelo.matchAll(/\{(\w+)\}/g)) vistos.add(m[1])
  return [...vistos]
}

/**
 * Descrição do item da OS a partir do catálogo: a atendente informa só o que
 * muda (local, equipamento...) + quantidade e valor unitário.
 */
export function descricaoServico(
  modeloTexto: string | null,
  nomeServico: string,
  campos: Record<string, string>,
  quantidade: number,
  valorUnitario: number,
  unidade: string,
): string {
  if (!modeloTexto) return nomeServico
  return preencheModelo(modeloTexto, {
    ...campos,
    quantidade: String(quantidade).replace('.', ','),
    unidade: unidade === 'M' ? 'metros' : unidade,
    valor_unitario: formataDinheiro(valorUnitario),
    valor: formataDinheiro(Math.round(quantidade * valorUnitario * 100) / 100),
  })
}
