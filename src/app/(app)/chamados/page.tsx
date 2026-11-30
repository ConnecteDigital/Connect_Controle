import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { listarChamados, obterChamado } from '@/lib/db/chamados'
import { hojeSP, periodo, type Atalho } from '@/lib/domain/periodo'
import { STATUS } from '@/lib/domain/status'
import { romaneioDoChamado } from '@/lib/romaneio-chamado'
import { podeOperar, podeVer, telaInicial } from '@/lib/permissoes'
import type { StatusChamado } from '@/lib/types'
import { ListaChamados } from './ListaChamados'
import { PERIODOS } from './periodos'
import type { DadosPeek } from './PeekChamado'

export const metadata = { title: 'Chamados' }

export default async function ChamadosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams
  const { sb, cad, contexto, praca, marca, sessao } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'chamados')) redirect(telaInicial(papel))
  if (!contexto) return null

  const per = (PERIODOS.some((p) => p.v === sp.p) ? sp.p : 'hoje') as Atalho | 'tudo'
  const intervalo = per === 'tudo' ? null : periodo(per)
  const status = STATUS.some((s) => s.valor === sp.s) ? (sp.s as StatusChamado) : null
  const id = sp.id && /^[0-9a-f-]{36}$/i.test(sp.id) ? sp.id : null

  // período inteiro (para as contagens dos filtros); o status filtra só a lista
  const [todos, completo] = await Promise.all([
    listarChamados(sb, { contexto, de: intervalo?.inicio, ate: intervalo?.fim, busca: sp.q, limite: 1000 }),
    id ? obterChamado(sb, id) : Promise.resolve(null),
  ])

  let detalhe: DadosPeek | null = null
  if (completo) {
    const c = completo.chamado
    const cpf = c.cliente_id
      ? (await sb.from('clientes').select('cpf_cnpj').eq('id', c.cliente_id).maybeSingle()).data?.cpf_cnpj ?? null
      : null
    detalhe = {
      ...completo,
      cliente_cpf: cpf,
      podeExcluir: sessao.gestor || c.atendente_id === sessao.userId,
      romaneio: c.agendado_data ? romaneioDoChamado(c, cad, sessao.empresa, sessao.profile.nome) : null,
    }
  }

  return (
    <ListaChamados todos={todos} per={per} periodoLabel={intervalo?.label ?? null} status={status} q={sp.q}
      pracaNome={praca?.nome} marcaNome={marca?.nome} cad={cad} detalhe={detalhe} selecionado={detalhe ? id : null}
      destaqueRomaneio={sp.romaneio === '1'} abrirOs={sp.os === '1'} podeOperar={podeOperar(papel)} hoje={hojeSP()} />
  )
}
