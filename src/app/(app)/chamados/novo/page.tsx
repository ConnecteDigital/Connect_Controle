import { carregarApp } from '@/lib/app-dados'
import { HORARIO_PADRAO } from '@/lib/domain/turno'
import { NovoChamadoPagina } from './NovoChamadoPagina'

/** Versão em página do novo chamado (link direto / celular). */
export default async function NovoChamadoPage() {
  const { sessao, cad, contexto, praca, marca } = await carregarApp()
  if (!contexto || !praca || !marca) return null
  return (
    <NovoChamadoPagina
      dados={{
        contexto, pracaNome: praca.nome, marcaNome: marca.nome_curto, uf: praca.uf,
        horario: sessao.empresa.config.horario_comercial ?? HORARIO_PADRAO,
        problemas: cad.problemas.map((p) => p.nome),
        tecnicos: cad.tecnicos.map((t) => ({ id: t.id, nome: t.nome, praca_id: t.praca_id, pracas_extra: t.pracas_extra })),
        motivosRecusa: cad.motivos.filter((m) => m.status !== 'terceirizado')
          .map((m) => ({ id: m.id, nome: m.nome, status: m.status as 'chamado' | 'orcamento' | 'no_local' | 'cancelado' })),
        regioes: cad.regioes.map((r) => ({ id: r.id, nome: r.nome, praca_id: r.praca_id })),
        pracasPorCidade: cad.pracas.filter((p) => p.por_cidade).map((p) => ({ id: p.id, cidades: p.cidades ?? [] })),
        cidadesDasPracas: cad.pracas.map((p) => ({ id: p.id, cidades: p.cidades ?? [] })),
      }}
    />
  )
}
