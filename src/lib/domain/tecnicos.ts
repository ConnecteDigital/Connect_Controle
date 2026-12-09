/* Técnicos responsáveis do chamado/OS: até 2 (com dois, metade do serviço pra cada). */

/** [tecnico_id, tecnico2_id] → lista sem vazios */
export const listaTecnicos = (t1?: string | null, t2?: string | null): string[] =>
  [t1, t2].filter((x, i, a): x is string => !!x && a.indexOf(x) === i)

/** Toque no nome: entra/sai; já com 2, troca o segundo. */
export function alternaTecnico(atual: string[], id: string): string[] {
  if (atual.includes(id)) return atual.filter((x) => x !== id)
  if (atual.length < 2) return [...atual, id]
  return [atual[0], id]
}

/** "Carlos" ou "Carlos e Mayck" (null se nenhum). */
export function nomesTecnicos(tecnicos: { id: string; nome: string }[], t1?: string | null, t2?: string | null, inativo = 'Técnico inativo'): string | null {
  const nomes = listaTecnicos(t1, t2).map((id) => tecnicos.find((t) => t.id === id)?.nome ?? inativo)
  return nomes.length ? nomes.join(' e ') : null
}

/** O "técnico" Terceiros: serviço passado pra outra pessoa/empresa. */
export const ehTerceiros = (nome?: string | null): boolean =>
  /^terceir/i.test((nome ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim())

/** Serviço terceirizado: o que sobra pra empresa depois do terceiro e do aluguel de máquina. */
export const liquidoTerceirizado = (total: number, terceiro: number, aluguel: number): number =>
  Math.round((total - terceiro - aluguel) * 100) / 100
