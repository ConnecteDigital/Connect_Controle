import { carregarApp } from '@/lib/app-dados'
import { listarChamados } from '@/lib/db/chamados'
import { periodo, type Atalho } from '@/lib/domain/periodo'
import { STATUS } from '@/lib/domain/status'
import type { StatusChamado } from '@/lib/types'
import { ListaChamados, PERIODOS } from './ListaChamados'

export const metadata = { title: 'Chamados' }

export default async function ChamadosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const { sb, cad, contexto, praca, marca } = await carregarApp()
  if (!contexto) return null
  const per = (PERIODOS.some((p) => p.v === sp.p) ? sp.p : 'hoje') as Atalho | 'tudo'
  const intervalo = per === 'tudo' ? null : periodo(per)
  const status = STATUS.some((s) => s.valor === sp.s) ? (sp.s as StatusChamado) : null
  // período inteiro (para as contagens das abas); o status filtra só a lista
  const todos = await listarChamados(sb, { contexto, de: intervalo?.inicio, ate: intervalo?.fim, busca: sp.q, limite: 1000 })
  return (
    <ListaChamados todos={todos} per={per} periodoLabel={intervalo?.label ?? null} status={status} q={sp.q}
      pracaNome={praca?.nome} marcaNome={marca?.nome} tecnicos={cad.tecnicos} regioes={cad.regioes} />
  )
}
