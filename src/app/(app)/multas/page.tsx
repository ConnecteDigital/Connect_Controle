import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { podeMultas, podeVer, telaInicial } from '@/lib/permissoes'
import { hojeSP } from '@/lib/domain/periodo'
import { listarMultas, listarTermos, listarViaturas } from '@/lib/db/multas'
import { TelaMultas, type TecnicoOpcao } from './TelaMultas'

export const metadata: Metadata = { title: 'Multas' }

export default async function MultasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sessao, sb } = await carregarApp()
  const p = sessao.profile
  if (!podeVer(p.papel, 'multas', { multas: p.pode_multas })) redirect(telaInicial(p.papel))

  // a frota é da rede toda: praças e técnicos sem o filtro de praça da atendente
  const [viaturas, multas, termos, pracas, tecnicos] = await Promise.all([
    listarViaturas(sb),
    listarMultas(sb),
    listarTermos(sb),
    sb.from('pracas').select('id,nome,uf').eq('ativo', true).order('nome').then((r) => (r.data ?? []) as { id: string; nome: string; uf: string | null }[]),
    sb.from('tecnicos').select('id,nome,praca_id,pracas_extra,telefone,ativo').order('nome').then((r) => (r.data ?? []) as TecnicoOpcao[]),
  ])
  const sel = typeof sp.id === 'string' ? sp.id : null
  // origem do link do técnico (mesma no servidor e no navegador: sem aviso de hidratação)
  const h = await headers()
  const origem = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? 'www.connectecontrole.com.br'}`

  return (
    <TelaMultas
      hoje={hojeSP()}
      origem={origem}
      viaturas={viaturas}
      multas={multas}
      termos={termos}
      pracas={pracas}
      tecnicos={tecnicos.filter((t) => !/terceir/i.test(t.nome))}
      podeEditar={podeMultas(p)}
      selecionadoInicial={sel}
    />
  )
}
