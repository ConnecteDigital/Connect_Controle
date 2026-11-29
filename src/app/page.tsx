import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { getSessao } from '@/lib/sessao'
import { lerContexto } from '@/lib/contexto'
import { carregarCadastros } from '@/lib/db/cadastros'
import { resumoPracas } from '@/lib/db/painel'
import { periodo } from '@/lib/domain/periodo'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { sair } from '@/app/actions/auth'

// Página provisória: só confirma que login, contexto e resumo funcionam.
// As telas de verdade entram na etapa de visual.
export default async function Inicio() {
  await connection()
  if (!isSupabaseConfigured) {
    return <main className="p-8">Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY no .env.local.</main>
  }
  const sessao = await getSessao()
  if (!sessao) redirect('/login')

  const sb = await createClient()
  const [cad, contexto] = await Promise.all([carregarCadastros(sb), lerContexto()])
  const hoje = periodo('hoje')
  const resumo = await resumoPracas(sb, { inicio: hoje.inicio, fim: hoje.fim })
  const praca = cad.pracas.find((p) => p.id === contexto?.praca_id)
  const marca = cad.marcas.find((m) => m.id === contexto?.marca_id)

  return (
    <main className="p-8 flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Olá, {sessao.profile.nome}</h1>
          <p className="text-sm text-[var(--foreground-soft)]">
            {sessao.empresa.nome} · {sessao.profile.papel} · trabalhando em: {praca && marca ? `${praca.nome} · ${marca.nome_curto}` : 'escolha praça e site'}
          </p>
        </div>
        <form action={sair}><button className="text-sm underline">Sair</button></form>
      </header>
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {resumo.map((r) => (
          <div key={`${r.praca_id}-${r.marca_id}`} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
            <div className="font-semibold">{r.praca} · {r.marca}</div>
            <div>{r.chamados} chamados · {r.agendados} agendados · {r.executados} executados · {r.cancelados} cancelados</div>
            <div>Faturado {formataDinheiro(r.faturado)} · ticket {formataDinheiro(r.ticket_medio)}</div>
          </div>
        ))}
      </section>
    </main>
  )
}
