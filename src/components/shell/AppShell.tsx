'use client'

import { createContext, useCallback, useContext, useMemo, useOptimistic, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { CalendarDays, ChevronsUpDown, LayoutGrid, ListChecks, LogOut, Plus, Search } from 'lucide-react'
import { trocarContexto } from '@/app/actions/chamados'
import { sair } from '@/app/actions/auth'
import { useToast, useAtalho } from '@/components/Toast'
import { AlternarTema } from '@/components/AlternarTema'
import { Gaveta } from '@/components/Gaveta'
import { Kbd } from '@/components/ui'
import { ChamadoRapido, BotaoSalvarChamado, type DadosChamadoRapido } from '@/components/chamado/ChamadoRapido'
import { PaletaComandos } from './PaletaComandos'
import type { Contexto, HorarioComercial } from '@/lib/types'

export interface Linha {
  praca_id: string
  praca: string
  uf: string | null
  marca_id: string
  marca: string
  cor: string | null
  telefone: string | null
}

interface AppCtx {
  abrirNovo: () => void
  abrirPaleta: () => void
  trocarLinha: (c: Contexto) => void
}
const Ctx = createContext<AppCtx>({ abrirNovo: () => {}, abrirPaleta: () => {}, trocarLinha: () => {} })
export const useApp = () => useContext(Ctx)

const NAV = [
  { href: '/chamados', label: 'Chamados', icone: ListChecks, tecla: 'C' },
  { href: '/agenda', label: 'Agenda', icone: CalendarDays, tecla: 'A' },
  { href: '/painel', label: 'Painel', icone: LayoutGrid, tecla: 'P' },
]

export function AppShell({ children, linhas, contexto, usuario, cadastros, horario, novoAbertoInicial = false }: {
  children: React.ReactNode
  linhas: Linha[]
  contexto: Contexto
  usuario: { nome: string; papel: string }
  cadastros: Pick<DadosChamadoRapido, 'problemas' | 'tecnicos' | 'motivosCancelamento'>
  horario: HorarioComercial
  novoAbertoInicial?: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const toast = useToast()
  const [, start] = useTransition()
  const [ctx, setCtxOtimista] = useOptimistic(contexto)
  const [novoAberto, setNovoAberto] = useState(novoAbertoInicial)
  const [paletaAberta, setPaletaAberta] = useState(false)
  const [salvando, setSalvando] = useState(false)

  const linha = linhas.find((l) => l.praca_id === ctx.praca_id && l.marca_id === ctx.marca_id) ?? linhas[0]

  const trocarLinha = useCallback((c: Contexto) => {
    start(async () => {
      setCtxOtimista(c)
      const r = await trocarContexto(c)
      if (!r.ok) toast(r.erro, { tipo: 'erro' })
      router.refresh()
    })
  }, [router, setCtxOtimista, toast])

  const valor = useMemo<AppCtx>(() => ({
    abrirNovo: () => setNovoAberto(true),
    abrirPaleta: () => setPaletaAberta(true),
    trocarLinha,
  }), [trocarLinha])

  useAtalho('k', () => setPaletaAberta((v) => !v), { comMeta: true })
  useAtalho('n', () => setNovoAberto(true))
  useAtalho('/', () => setPaletaAberta(true))

  const dadosNovo: DadosChamadoRapido = {
    contexto: ctx,
    pracaNome: linha?.praca ?? '',
    marcaNome: linha?.marca ?? '',
    uf: linha?.uf ?? null,
    horario,
    ...cadastros,
  }

  const ativo = (href: string) => pathname === href || pathname.startsWith(href + '/')

  return (
    <Ctx.Provider value={valor}>
      <div className="min-h-dvh md:grid md:grid-cols-[248px_minmax(0,1fr)]">
        {/* ------------------------------ sidebar (desktop) */}
        <aside className="sticky top-0 hidden h-dvh flex-col gap-5 bg-ink px-3 py-4 text-ink-fg md:flex">
          <Link href="/chamados" className="flex items-center gap-2 px-2 text-[14.5px] font-bold tracking-[-0.01em]">
            <span className="size-[18px] rounded-[5px] bg-primary" /> Connect Controle
          </Link>

          <LinhaAtiva linha={linha} onClick={() => setPaletaAberta(true)} />

          <button type="button" onClick={() => setNovoAberto(true)} data-testid="novo-chamado"
            className="flex h-10 items-center justify-between rounded-lg bg-primary px-3 text-[13.5px] font-semibold text-on-primary transition-colors hover:bg-primary-dark hover:text-white">
            <span className="flex items-center gap-2"><Plus size={16} strokeWidth={2.4} /> Novo chamado</span>
            <Kbd>N</Kbd>
          </button>

          <nav className="flex flex-1 flex-col gap-0.5">
            {NAV.map(({ href, label, icone: Icone }) => (
              <Link key={href} href={href} data-active={ativo(href) || undefined}
                className="group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-ink-soft transition-colors hover:bg-ink-active hover:text-ink-fg data-[active]:bg-ink-active data-[active]:font-semibold data-[active]:text-ink-fg">
                <Icone size={17} strokeWidth={1.9} className="group-data-[active]:text-primary" />
                {label}
              </Link>
            ))}
            <button type="button" onClick={() => setPaletaAberta(true)}
              className="mt-1 flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] text-ink-soft transition-colors hover:bg-ink-active hover:text-ink-fg">
              <Search size={17} strokeWidth={1.9} /> Buscar
              <span className="ml-auto"><Kbd>Ctrl K</Kbd></span>
            </button>
          </nav>

          <div className="flex items-center gap-2 border-t border-[var(--sidebar-border)] px-1.5 pt-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink-active text-[11px] font-bold text-ink-fg">
              {usuario.nome.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[12.5px] font-semibold">{usuario.nome}</p>
              <p className="text-[11px] capitalize text-ink-soft">{usuario.papel}</p>
            </div>
            <AlternarTema className="grid size-7 place-items-center rounded-md text-ink-soft hover:bg-ink-active hover:text-ink-fg" />
            <form action={sair}>
              <button className="grid size-7 place-items-center rounded-md text-ink-soft hover:bg-ink-active hover:text-ink-fg" aria-label="Sair" title="Sair"><LogOut size={15} /></button>
            </form>
          </div>
        </aside>

        {/* ------------------------------ topo (celular) */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 bg-ink px-3 text-ink-fg md:hidden">
          <span className="size-[18px] shrink-0 rounded-[5px] bg-primary" />
          <LinhaAtiva linha={linha} onClick={() => setPaletaAberta(true)} compacta />
          <AlternarTema className="ml-auto grid size-9 place-items-center rounded-lg text-ink-soft" />
        </header>

        <main className="min-w-0 px-4 pb-28 pt-5 sm:px-6 md:px-8 md:pb-10 md:pt-7 xl:px-10">
          <div className="mx-auto max-w-[1320px]">{children}</div>
        </main>

        {/* ------------------------------ barra inferior (celular) */}
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-end border-t border-line bg-surface/95 px-2 pt-1.5 backdrop-blur md:hidden">
          {NAV.slice(0, 2).map(({ href, label, icone: Icone }) => (
            <Link key={href} href={href} className={`flex flex-col items-center gap-0.5 py-1 text-[11px] ${ativo(href) ? 'font-semibold text-fg' : 'text-soft'}`}>
              <Icone size={20} strokeWidth={ativo(href) ? 2.2 : 1.8} className={ativo(href) ? 'text-primary' : ''} />{label}
            </Link>
          ))}
          <button type="button" onClick={() => setNovoAberto(true)} aria-label="Novo chamado"
            className="mx-auto -mt-5 grid size-14 place-items-center rounded-2xl bg-primary text-on-primary shadow-float">
            <Plus size={26} strokeWidth={2.4} />
          </button>
          {NAV.slice(2).map(({ href, label, icone: Icone }) => (
            <Link key={href} href={href} className={`flex flex-col items-center gap-0.5 py-1 text-[11px] ${ativo(href) ? 'font-semibold text-fg' : 'text-soft'}`}>
              <Icone size={20} strokeWidth={ativo(href) ? 2.2 : 1.8} className={ativo(href) ? 'text-primary' : ''} />{label}
            </Link>
          ))}
          <form action={sair} className="flex">
            <button className="flex w-full flex-col items-center gap-0.5 py-1 text-[11px] text-soft"><LogOut size={20} strokeWidth={1.8} />Sair</button>
          </form>
        </nav>
      </div>

      <PaletaComandos key={paletaAberta ? 'aberta' : 'fechada'} aberta={paletaAberta} aoFechar={() => setPaletaAberta(false)} linhas={linhas} atual={ctx}
        aoTrocarLinha={trocarLinha} aoNovo={() => setNovoAberto(true)} />

      <Gaveta aberta={novoAberto} aoFechar={() => setNovoAberto(false)} titulo="Novo chamado"
        sub={<span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: linha?.cor ?? undefined }} />{linha?.praca} · {linha?.marca}<span className="num text-faint">{linha?.telefone ? `· ${linha.telefone}` : ''}</span></span>}
        rodape={<BotaoSalvarChamado idForm="form-chamado-gaveta" salvando={salvando} />}>
        <ChamadoRapido key={`${ctx.praca_id}-${ctx.marca_id}-${novoAberto}`} dados={dadosNovo} idForm="form-chamado-gaveta" aoMudarSalvando={setSalvando}
          aoSalvar={(c, status) => {
            setNovoAberto(false)
            if (status === 'agendado') {
              router.push(`/chamados/${c.id}?romaneio=1`)
            } else {
              toast(`${c.numero} criado`, { acao: { label: 'Abrir', fazer: () => router.push(`/chamados/${c.id}`) } })
              router.refresh()
            }
          }} />
      </Gaveta>
    </Ctx.Provider>
  )
}

/** Assinatura do app: a linha de atendimento em que a atendente está (praça · marca · telefone). */
function LinhaAtiva({ linha, onClick, compacta }: { linha?: Linha; onClick: () => void; compacta?: boolean }) {
  if (!linha) return null
  return (
    <button type="button" onClick={onClick} data-testid="contexto" title="Trocar praça/site (Ctrl+K)"
      className={`group flex min-w-0 items-center gap-2.5 rounded-xl text-left transition-colors ${compacta ? 'h-10 flex-1 px-2.5 hover:bg-ink-active' : 'border border-[var(--sidebar-border)] bg-ink-active/60 px-3 py-2.5 hover:border-white/15 hover:bg-ink-active'}`}>
      <span className="relative grid size-8 shrink-0 place-items-center rounded-lg" style={{ background: `color-mix(in srgb, ${linha.cor ?? '#f97316'} 22%, transparent)` }}>
        <span className="size-2.5 rounded-full" style={{ background: linha.cor ?? '#f97316', boxShadow: `0 0 0 3px color-mix(in srgb, ${linha.cor ?? '#f97316'} 30%, transparent)` }} />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[13.5px] font-semibold">{linha.praca}</span>
        <span className="flex items-center gap-1.5 truncate text-[11.5px] text-ink-soft">
          <span className="font-semibold" style={{ color: linha.cor ?? undefined }}>{linha.marca}</span>
          <span className="num">{linha.telefone ?? 'sem telefone'}</span>
        </span>
      </span>
      <ChevronsUpDown size={15} className="shrink-0 text-ink-soft group-hover:text-ink-fg" />
    </button>
  )
}
