import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { podeVer, telaInicial } from '@/lib/permissoes'
import { hojeSP } from '@/lib/domain/periodo'
import { listarOsNotas, type AbaNota } from '@/lib/db/financeiro'
import { carregarConfigNota, situacaoCertificado } from '@/lib/db/notas'
import { ibgeMunicipality } from '@/lib/nfse/danfse/ibge-municipalities'
import { filtroDaUrl } from '@/app/(app)/financeiro/filtro'
import { TelaNotas } from './TelaNotas'

export const metadata: Metadata = { title: 'Notas fiscais' }
// a emissão fala com a Sefin: perto dela (São Paulo) e com folga de tempo
export const maxDuration = 60

export default async function NotasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const { sessao, sb, cad } = await carregarApp()
  const papel = sessao.profile.papel
  if (!podeVer(papel, 'notas')) redirect(telaInicial(papel))

  const hoje = hojeSP()
  const filtro = filtroDaUrl(sp, cad.pracas, hoje)
  const cfg = await carregarConfigNota(sb)
  const ambiente = cfg?.ambiente ?? 'producao'
  const itens = await listarOsNotas(sb, { inicio: filtro.inicio, fim: filtro.fim, praca_id: filtro.praca_id }, ambiente)
  const aba = (['sem', 'emitidas', 'erro'] as AbaNota[]).find((a) => a === sp.aba)
  const ret = ibgeMunicipality(cfg?.ibge_retencao ?? undefined)

  return (
    <TelaNotas
      base="/notas"
      filtro={filtro}
      hoje={hoje}
      pracas={cad.pracas.map((p) => ({ id: p.id, nome: p.nome }))}
      marcas={cad.marcas.map((m) => ({ id: m.id, nome_curto: m.nome_curto, cor: m.cor }))}
      itens={itens}
      abaInicial={aba}
      idInicial={typeof sp.id === 'string' ? sp.id : null}
      gestor={sessao.gestor}
      config={{
        ambiente,
        aliquota: cfg?.aliquota_iss ?? 2,
        retencao: ret ? { cidade: ret.name, uf: ret.state } : null,
        reterIss: cfg?.reter_iss ?? 'nunca',
        certificado: situacaoCertificado(cfg),
      }}
    />
  )
}
