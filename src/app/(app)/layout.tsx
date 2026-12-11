import { carregarApp } from '@/lib/app-dados'
import { AppShell, type Linha } from '@/components/shell/AppShell'
import { HORARIO_PADRAO } from '@/lib/domain/turno'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { sessao, cad, contexto, todasMarcas } = await carregarApp()
  if (!contexto) return <main className="p-8">Nenhuma praça cadastrada.</main>

  const linhas: Linha[] = cad.pracas.flatMap((p) =>
    cad.marcas
      .map((m) => ({ m, s: cad.sites.find((s) => s.praca_id === p.id && s.marca_id === m.id) }))
      .filter((x) => x.s)
      .map(({ m, s }) => ({
        praca_id: p.id, praca: p.nome, uf: p.uf,
        marca_id: m.id, marca: m.nome_curto, cor: m.cor, telefone: s!.telefone,
      })),
  )

  return (
    <AppShell
      linhas={linhas}
      contexto={contexto}
      todasMarcas={todasMarcas}
      usuario={{ nome: sessao.profile.nome, papel: sessao.profile.papel, multas: !!sessao.profile.pode_multas }}
      horario={sessao.empresa.config.horario_comercial ?? HORARIO_PADRAO}
      cadastros={{
        problemas: cad.problemas.map((p) => p.nome),
        tecnicos: cad.tecnicos.map((t) => ({ id: t.id, nome: t.nome, praca_id: t.praca_id, pracas_extra: t.pracas_extra })),
        motivosRecusa: cad.motivos.filter((m) => m.status !== 'terceirizado')
          .map((m) => ({ id: m.id, nome: m.nome, status: m.status as 'chamado' | 'orcamento' | 'no_local' | 'cancelado' })),
        regioes: cad.regioes.map((r) => ({ id: r.id, nome: r.nome, praca_id: r.praca_id })),
        pracasPorCidade: cad.pracas.filter((p) => p.por_cidade).map((p) => ({ id: p.id, cidades: p.cidades ?? [] })),
        cidadesDasPracas: cad.pracas.map((p) => ({ id: p.id, cidades: p.cidades ?? [] })),
      }}
    >
      {children}
    </AppShell>
  )
}
