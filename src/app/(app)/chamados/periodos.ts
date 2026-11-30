// Fica fora do componente cliente: a página (servidor) também lê esta lista.
import type { Atalho } from '@/lib/domain/periodo'

export const PERIODOS: { v: Atalho | 'tudo'; l: string }[] = [
  { v: 'hoje', l: 'Hoje' }, { v: 'ontem', l: 'Ontem' }, { v: 'semana', l: 'Semana' },
  { v: 'mes', l: 'Mês' }, { v: 'mes_passado', l: 'Mês passado' }, { v: 'tudo', l: 'Tudo' },
]
