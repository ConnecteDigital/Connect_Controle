import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { listarTecnicos, ultimasOsDoTecnico, type UltimaOs } from '@/lib/db/tecnicos'
import { periodo } from '@/lib/domain/periodo'
import { podeVer, telaInicial } from '@/lib/permissoes'
import { TelaTecnicos } from './TelaTecnicos'

export const metadata = { title: 'Técnicos' }

export default async function TecnicosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { sessao, sb, cad } = await carregarApp()
  if (!podeVer(sessao.profile.papel, 'tecnicos')) redirect(telaInicial(sessao.profile.papel))
  const sp = await searchParams
  const id = typeof sp.id === 'string' ? sp.id : null
  const mes = periodo('mes')
  const [tecnicos, ultimas] = await Promise.all([
    listarTecnicos(sb, mes.inicio, mes.fim),
    id ? ultimasOsDoTecnico(sb, id).catch(() => null) : Promise.resolve(null),
  ])
  const nomeMes = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${mes.inicio}T12:00:00Z`))
  const ultimasIniciais: Record<string, UltimaOs[]> = id && ultimas ? { [id]: ultimas } : {}
  return (
    <TelaTecnicos tecnicos={tecnicos} pracas={cad.pracas.map((p) => ({ id: p.id, nome: p.nome }))} mes={nomeMes}
      idInicial={id && tecnicos.some((t) => t.id === id) ? id : null} ultimasIniciais={ultimasIniciais} />
  )
}
