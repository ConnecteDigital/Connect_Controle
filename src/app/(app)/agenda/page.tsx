import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { dataValida, visitasPeriodo } from '@/lib/db/agenda'
import { hojeSP, horaSP } from '@/lib/domain/periodo'
import { podeVer, telaInicial, veRedeToda } from '@/lib/permissoes'
import { Vazio } from '@/components/ui'
import { intervaloDaVisao, montarAgenda, type EscopoAgenda, type Visao } from './montar'
import { TelaAgenda } from './TelaAgenda'

export const metadata: Metadata = { title: 'Agenda' }

/**
 * Agenda da praça por técnico. ?d=yyyy-mm-dd (padrão hoje), ?v=dia|semana,
 * ?ver=marca|praca (só master; atendente vê sempre a linha em que está).
 */
export default async function AgendaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { sessao, sb, cad, contexto, praca, marca, todasMarcas } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'agenda')) redirect(telaInicial(papel))
  if (!contexto) return <Vazio titulo="Nenhuma praça cadastrada" />

  const sp = await searchParams
  const hoje = hojeSP()
  const data = dataValida(sp.d) ? sp.d : hoje
  const visao: Visao = sp.v === 'semana' ? 'semana' : 'dia'
  const gestor = veRedeToda(papel)
  const escopo: EscopoAgenda = gestor && sp.ver !== 'marca' ? 'praca' : 'marca'

  const { de, ate } = intervaloDaVisao(visao, data)
  const visitas = await visitasPeriodo(sb, {
    praca_id: contexto.praca_id,
    marca_id: escopo === 'marca' && !todasMarcas ? contexto.marca_id : null,
  }, de, ate)

  const marcas = cad.marcas.filter((m) => cad.sites.some((s) => s.praca_id === contexto.praca_id && s.marca_id === m.id))
  const dados = montarAgenda({
    visitas, visao, data, hoje, agora: horaSP(), escopo,
    mostrarSeletor: gestor,
    praca: praca ? { id: praca.id, nome: praca.nome } : null,
    marca: marca ? { id: marca.id, nome_curto: marca.nome_curto } : null,
    marcas: marcas.map((m) => ({ id: m.id, nome_curto: m.nome_curto, cor: m.cor })),
    tecnicos: cad.tecnicos.map((t) => ({ id: t.id, nome: t.nome, praca_id: t.praca_id })),
  })

  return <TelaAgenda d={dados} />
}
