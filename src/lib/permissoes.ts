import type { Papel } from '@/lib/types'

/**
 * Quem vê o quê. A segurança de verdade está no banco (RLS por papel —
 * migration 0002); aqui é só o que aparece na tela.
 */
export type Modulo =
  | 'inicio' | 'chamados' | 'agenda' | 'orcamentos' | 'clientes' | 'os'
  | 'financeiro' | 'comissoes' | 'multas' | 'notas' | 'relatorios' | 'painel' | 'tecnicos' | 'configuracoes' | 'ia'

export const PAPEL_LABEL: Record<Papel, string> = {
  master: 'Master',
  atendente: 'Atendente',
  financeiro: 'Financeiro',
  visualizador: 'Visualizador',
  coordenador: 'Coordenadora',
}

/** A ordem importa: os 7 primeiros vão na pílula do topo, o resto em "Mais". */
const ACESSO: Record<Papel, Modulo[]> = {
  master: ['inicio', 'chamados', 'agenda', 'orcamentos', 'os', 'financeiro', 'painel', 'relatorios', 'clientes', 'comissoes', 'multas', 'notas', 'tecnicos', 'configuracoes', 'ia'],
  atendente: ['inicio', 'chamados', 'agenda', 'orcamentos', 'os', 'notas', 'clientes'],
  // financeiro: contas, baixa de comissão dos técnicos e notas (sem dashboard de desempenho)
  financeiro: ['financeiro', 'comissoes', 'os', 'notas'],
  visualizador: ['painel', 'relatorios'],
  // vê a operação de todas as bases, sem criar nada
  coordenador: ['inicio', 'chamados', 'agenda', 'painel', 'relatorios', 'os', 'orcamentos', 'clientes'],
}

export function podeVer(papel: Papel, modulo: Modulo, extra?: { multas?: boolean }): boolean {
  if (modulo === 'multas' && extra?.multas) return true
  return ACESSO[papel]?.includes(modulo) ?? false
}

/** `multas`: quem cuida da frota (profiles.pode_multas) ganha o módulo além do papel. */
export function modulosDe(papel: Papel, extra?: { multas?: boolean }): Modulo[] {
  const m = ACESSO[papel] ?? []
  return extra?.multas && !m.includes('multas') ? [...m, 'multas'] : m
}

/** Lança multas e gera termos (master ou quem cuida da frota). */
export const podeMultas = (p: { papel: Papel; pode_multas?: boolean }) => p.papel === 'master' || !!p.pode_multas

/** Pode criar/editar chamados, clientes, OS e orçamentos. */
export const podeOperar = (p: Papel) => p === 'master' || p === 'atendente' || p === 'coordenador'
/** Pode mexer no financeiro, pagamento de OS e comissões. */
export const podeFinanceiro = (p: Papel) => p === 'master' || p === 'financeiro'
/** Emite nota fiscal (a configuração do certificado é só do master). */
export const podeEmitirNota = (p: Papel) => p === 'master' || p === 'atendente' || p === 'financeiro'
/** Vê a rede toda (atendente vê só a linha em que está). */
export const veRedeToda = (p: Papel) => p !== 'atendente'

/** Primeira tela de cada papel. */
export function telaInicial(p: Papel): string {
  return p === 'visualizador' ? '/painel' : p === 'financeiro' ? '/financeiro' : '/inicio'
}
