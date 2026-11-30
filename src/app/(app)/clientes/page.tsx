import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { contarClientes, fichaCliente, listarClientesResumo, type FichaCliente, type FiltroClientes } from '@/lib/db/clientes'
import { hojeSP } from '@/lib/domain/periodo'
import { podeOperar, podeVer, telaInicial } from '@/lib/permissoes'
import { TelaClientes } from './TelaClientes'

export const metadata = { title: 'Clientes' }

const FILTROS: FiltroClientes[] = ['todos', 'negativados', 'recorrentes']
const um = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined)

/**
 * Clientes da rede: busca, chips e painel com o histórico. A leitura segue
 * a RLS (clientes e chamados da empresa toda, como a ficha antiga).
 */
export default async function ClientesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { sessao, sb, cad } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'clientes')) redirect(telaInicial(papel))
  const sp = await searchParams
  const q = um(sp.q)?.trim() || undefined
  const filtro = (FILTROS.find((f) => f === um(sp.f)) ?? 'todos') as FiltroClientes
  const id = um(sp.id) ?? null

  const [clientes, contagem, ficha] = await Promise.all([
    listarClientesResumo(sb, { q, filtro }),
    contarClientes(sb),
    id ? fichaCliente(sb, id).catch(() => null) : Promise.resolve(null),
  ])
  const fichasIniciais: Record<string, FichaCliente> = ficha ? { [ficha.cliente.id]: ficha } : {}

  return (
    <TelaClientes clientes={clientes} contagem={contagem} filtro={filtro} q={q} hoje={hojeSP()} podeEditar={podeOperar(papel)}
      pracas={cad.pracas.map((p) => ({ id: p.id, nome: p.nome }))}
      marcas={cad.marcas.map((m) => ({ id: m.id, nome_curto: m.nome_curto, cor: m.cor }))}
      idInicial={ficha ? ficha.cliente.id : null} fichasIniciais={fichasIniciais} />
  )
}
