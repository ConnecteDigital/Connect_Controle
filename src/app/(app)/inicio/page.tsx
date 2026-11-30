import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { carregarInicio } from '@/lib/db/inicio'
import { hojeSP, horaSP } from '@/lib/domain/periodo'
import { podeVer, telaInicial, veRedeToda } from '@/lib/permissoes'
import { Vazio } from '@/components/ui'
import { montarInicio, type Escopo } from './montar'
import { TelaInicio } from './TelaInicio'

export const metadata: Metadata = { title: 'Início' }

/**
 * Início: o dia da operação. Atendente vê a linha em que está (praça × marca);
 * master/financeiro veem a praça do contexto com as duas marcas, e podem
 * trocar para só a marca ou a rede toda (?ver=marca|praca|rede).
 */
export default async function InicioPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { sessao, sb, cad, contexto, praca, marca } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'inicio')) redirect(telaInicial(papel))
  if (!contexto) return <Vazio titulo="Nenhuma praça cadastrada" />

  const sp = await searchParams
  const gestor = veRedeToda(papel)
  const pedido = typeof sp.ver === 'string' ? sp.ver : ''
  const escopo: Escopo = !gestor ? 'marca' : pedido === 'marca' || pedido === 'rede' ? pedido : 'praca'

  const hoje = hojeSP()
  const agora = horaSP()
  const brutos = await carregarInicio(sb, {
    praca_id: escopo === 'rede' ? null : contexto.praca_id,
    marca_id: escopo === 'marca' ? contexto.marca_id : null,
  }, hoje)

  const marcasDaPraca = escopo === 'rede'
    ? cad.marcas
    : cad.marcas.filter((m) => cad.sites.some((s) => s.praca_id === contexto.praca_id && s.marca_id === m.id))

  const dados = montarInicio({
    brutos, hoje, agora, escopo,
    nomeUsuario: sessao.profile.nome,
    mostrarSeletor: gestor,
    praca: praca ? { id: praca.id, nome: praca.nome } : null,
    marca: marca ? { id: marca.id, nome_curto: marca.nome_curto } : null,
    marcas: marcasDaPraca.map((m) => ({ id: m.id, nome_curto: m.nome_curto, cor: m.cor })),
    pracas: cad.pracas.map((p) => ({ id: p.id, nome: p.nome })),
    tecnicos: cad.tecnicos.map((t) => ({ id: t.id, nome: t.nome, praca_id: t.praca_id })),
  })

  return <TelaInicio d={dados} />
}
