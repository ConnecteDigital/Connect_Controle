import Link from 'next/link'
import { carregarApp } from '@/lib/app-dados'
import { sair } from '@/app/actions/auth'
import { SeletorContexto } from '@/components/SeletorContexto'
import { NavLink } from '@/components/NavLink'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { sessao, cad, contexto } = await carregarApp()

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-20 bg-[var(--sidebar-bg)] text-[var(--sidebar-foreground)]">
        <div className="mx-auto max-w-7xl px-4 h-14 flex items-center gap-4">
          <Link href="/chamados" className="flex items-center gap-2 font-bold shrink-0">
            <span className="size-5 rounded bg-[var(--primary)]" />
            <span className="hidden sm:inline">Connect Controle</span>
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            <NavLink href="/chamados">Chamados</NavLink>
            <NavLink href="/agenda">Agenda</NavLink>
            <NavLink href="/painel">Painel</NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {contexto && (
              <SeletorContexto
                contexto={contexto}
                pracas={cad.pracas.map((p) => ({ id: p.id, nome: p.nome }))}
                sites={cad.sites.map((s) => ({ praca_id: s.praca_id, marca_id: s.marca_id }))}
                marcas={cad.marcas.map((m) => ({ id: m.id, nome: m.nome_curto, cor: m.cor }))}
              />
            )}
            <form action={sair} className="flex items-center gap-2 text-xs text-[var(--sidebar-foreground-soft)]">
              <span className="hidden md:inline">{sessao.profile.nome}</span>
              <button className="underline hover:text-white">Sair</button>
            </form>
          </div>
        </div>
      </header>
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6">{children}</main>
    </div>
  )
}
