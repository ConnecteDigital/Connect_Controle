import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { carregarRede, listarUsuarios } from '@/lib/db/config'
import { carregarConfigNota } from '@/lib/db/notas'
import { hojeSP } from '@/lib/domain/periodo'
import { HORARIO_PADRAO } from '@/lib/domain/turno'
import { podeVer, telaInicial } from '@/lib/permissoes'
import { TelaConfig } from './TelaConfig'
import { ABAS, type Aba } from './abas'

export const metadata = { title: 'Configurações' }

export default async function ConfiguracoesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { sessao, sb } = await carregarApp()
  if (!podeVer(sessao.profile.papel, 'configuracoes')) redirect(telaInicial(sessao.profile.papel))
  const sp = await searchParams
  const aba = (ABAS.find((a) => a.v === sp.aba)?.v ?? 'usuarios') as Aba
  const [{ usuarios, comEmail }, rede, configNota] = await Promise.all([listarUsuarios(sb), carregarRede(sb), carregarConfigNota(sb)])
  const cfg = sessao.empresa.config
  return (
    <TelaConfig abaInicial={aba} usuarios={usuarios} comEmail={comEmail} eu={sessao.userId}
      marcas={rede.marcas} pracas={rede.pracas} sites={rede.sites}
      horario={cfg.horario_comercial ?? HORARIO_PADRAO} romaneioModelo={typeof cfg.romaneio_modelo === 'string' ? cfg.romaneio_modelo : null}
      hoje={hojeSP()} configNota={configNota} />
  )
}
