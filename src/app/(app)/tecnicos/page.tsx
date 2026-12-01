import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { listarTecnicos, ultimasOsDoTecnico, type UltimaOs } from '@/lib/db/tecnicos'
import { lerPeriodo } from '@/lib/domain/periodo'
import { podeVer, telaInicial } from '@/lib/permissoes'
import { TelaTecnicos } from './TelaTecnicos'

export const metadata = { title: 'Técnicos' }

export default async function TecnicosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { sessao, sb, cad } = await carregarApp()
  if (!podeVer(sessao.profile.papel, 'tecnicos')) redirect(telaInicial(sessao.profile.papel))
  const sp = await searchParams
  const id = typeof sp.id === 'string' ? sp.id : null
  const { chave, periodo: per } = lerPeriodo(sp, 'mes', { permitidos: ['hoje', 'ontem', 'semana', 'mes', 'mes_passado', 'ano', 'ano_passado'], maxDias: 400 })
  const mes = per!
  const [tecnicos, ultimas] = await Promise.all([
    listarTecnicos(sb, mes.inicio, mes.fim),
    id ? ultimasOsDoTecnico(sb, id).catch(() => null) : Promise.resolve(null),
  ])
  const nomeMes = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${mes.inicio}T12:00:00Z`))
  // complemento de frase: "em novembro de 2026", "no mês passado", "de 01/11 – 15/11"
  const quando = chave === 'mes' ? `em ${nomeMes}` : chave === 'custom' ? `de ${mes.label}` : ({
    hoje: 'hoje', ontem: 'ontem', semana: 'na semana', mes_passado: 'no mês passado', ano: 'no ano', ano_passado: 'no ano passado',
  } as Record<string, string>)[chave] ?? mes.label.toLowerCase()
  const ultimasIniciais: Record<string, UltimaOs[]> = id && ultimas ? { [id]: ultimas } : {}
  return (
    <TelaTecnicos tecnicos={tecnicos} pracas={cad.pracas.map((p) => ({ id: p.id, nome: p.nome }))} quando={quando} periodo={{ chave, de: mes.inicio, ate: mes.fim }}
      idInicial={id && tecnicos.some((t) => t.id === id) ? id : null} ultimasIniciais={ultimasIniciais} />
  )
}
