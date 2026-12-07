import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { podeVer, telaInicial } from '@/lib/permissoes'
import { carregarUsoIA } from '@/lib/db/ia-uso'
import { lerPeriodo } from '@/lib/domain/periodo'
import { resumoUsoIA } from '@/lib/domain/ia-uso'
import { UsoIA } from './UsoIA'

export const metadata: Metadata = { title: 'Uso da IA' }

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/** Uso da IA (só master): quem usa, quanto custa e onde a IA erra. */
export default async function UsoIAPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sb, sessao } = await carregarApp()
  if (!podeVer(sessao.profile.papel, 'ia')) redirect(telaInicial(sessao.profile.papel))

  const escolhido = lerPeriodo(sp, 'mes', { permitidos: ['hoje', 'ontem', 'semana', 'mes', 'mes_passado', 'ano', 'ano_passado'], maxDias: 366 })
  const { inicio, fim } = escolhido.periodo!
  const linhas = await carregarUsoIA(sb, { inicio, fim })

  return (
    <UsoIA
      per={escolhido.chave}
      inicio={inicio}
      fim={fim}
      periodoTexto={inicio === fim ? br(inicio) : `${br(inicio)} a ${br(fim)}`}
      resumo={resumoUsoIA(linhas)}
      linhas={linhas.slice(0, 200)}
    />
  )
}
