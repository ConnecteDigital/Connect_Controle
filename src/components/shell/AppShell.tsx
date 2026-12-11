'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'motion/react'
import {
  BarChart3, CalendarDays, Check, ChevronDown, FileText, Home, LayoutGrid, ListChecks, LogOut, MapPin, Moon, Plus, Receipt,
  Search, Settings, Sun, Users, Wallet, Wrench, HandCoins, UserCog, Sparkles, CarFront,
} from 'lucide-react'
import { trocarContexto } from '@/app/actions/chamados'
import { sair } from '@/app/actions/auth'
import { useToast, useAtalho } from '@/components/Toast'
import { Gaveta } from '@/components/Gaveta'
import { AutoAtualizar } from './AutoAtualizar'
import { ChamadoRapido, BotaoSalvarChamado, type DadosChamadoRapido } from '@/components/chamado/ChamadoRapido'
import { PaletaComandos } from './PaletaComandos'
import { modulosDe, podeOperar, PAPEL_LABEL, type Modulo } from '@/lib/permissoes'
import type { Contexto, HorarioComercial, Papel } from '@/lib/types'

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
  papel: Papel
}
const Ctx = createContext<AppCtx>({ abrirNovo: () => {}, abrirPaleta: () => {}, trocarLinha: () => {}, papel: 'atendente' })
export const useApp = () => useContext(Ctx)

export const MODULOS: Record<Modulo, { href: string; label: string; curto?: string; icone: typeof Home }> = {
  inicio: { href: '/inicio', label: 'Início', icone: Home },
  chamados: { href: '/chamados', label: 'Chamados', icone: ListChecks },
  agenda: { href: '/agenda', label: 'Agenda', icone: CalendarDays },
  orcamentos: { href: '/orcamentos', label: 'Orçamentos', icone: FileText },
  os: { href: '/os', label: 'Ordens de serviço', curto: 'OS', icone: Wrench },
  financeiro: { href: '/financeiro', label: 'Financeiro', icone: Wallet },
  comissoes: { href: '/comissoes', label: 'Comissões', icone: HandCoins },
  multas: { href: '/multas', label: 'Multas', icone: CarFront },
  notas: { href: '/notas', label: 'Notas fiscais', icone: Receipt },
  relatorios: { href: '/relatorios', label: 'Relatórios', icone: BarChart3 },
  painel: { href: '/painel', label: 'Painel', icone: LayoutGrid },
  clientes: { href: '/clientes', label: 'Clientes', icone: Users },
  tecnicos: { href: '/tecnicos', label: 'Técnicos', icone: UserCog },
  configuracoes: { href: '/configuracoes', label: 'Configurações', icone: Settings },
  ia: { href: '/ia', label: 'Uso da IA', icone: Sparkles },
}
/** Telas com o próprio botão laranja de criar: o "+ Novo" do topo some (N continua abrindo). */
const TELAS_COM_BOTAO_PROPRIO = ['/financeiro', '/comissoes', '/notas', '/orcamentos', '/multas']
/** Até 7 módulos ficam na pílula; o resto vai para "Mais". */
const NA_PILULA = 7

export function AppShell({ children, linhas, contexto, usuario, cadastros, horario, novoAbertoInicial = false, todasMarcas = false }: {
  children: React.ReactNode
  linhas: Linha[]
  contexto: Contexto
  usuario: { nome: string; papel: Papel; multas?: boolean }
  cadastros: Pick<DadosChamadoRapido, 'problemas' | 'tecnicos' | 'motivosRecusa' | 'regioes' | 'pracasPorCidade' | 'cidadesDasPracas'>
  horario: HorarioComercial
  novoAbertoInicial?: boolean
  /** "Todas" no seletor de marca: SOS + Rápido juntos nas listas */
  todasMarcas?: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const toast = useToast()
  const [, start] = useTransition()
  const [ctx, setCtxOtimista] = useOptimistic(contexto)
  const [novoAberto, setNovoAberto] = useState(novoAbertoInicial)
  const [novoSujo, setNovoSujo] = useState(false)
  const [paletaAberta, setPaletaAberta] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [maisCelular, setMaisCelular] = useState(false)

  const linha = linhas.find((l) => l.praca_id === ctx.praca_id && l.marca_id === ctx.marca_id) ?? linhas[0]
  const opera = podeOperar(usuario.papel)
  const modulos = modulosDe(usuario.papel, { multas: usuario.multas })
  const naPilula = modulos.slice(0, NA_PILULA)
  const noMais = modulos.slice(NA_PILULA)

  const trocarLinha = useCallback((c: Contexto, todas?: boolean) => {
    start(async () => {
      setCtxOtimista(c)
      const r = await trocarContexto(c, todas)
      if (!r.ok) toast(r.erro, { tipo: 'erro' })
      router.refresh()
    })
  }, [router, setCtxOtimista, toast])

  const abrirNovo = useCallback(() => { if (opera) setNovoAberto(true) }, [opera])
  const valor = useMemo<AppCtx>(() => ({ abrirNovo, abrirPaleta: () => setPaletaAberta(true), trocarLinha, papel: usuario.papel }), [abrirNovo, trocarLinha, usuario.papel])

  useAtalho('k', () => setPaletaAberta((v) => !v), { comMeta: true })
  useAtalho('n', abrirNovo)
  useAtalho('/', () => setPaletaAberta(true))

  const ativo = (href: string) => pathname === href || pathname.startsWith(href + '/')

  const dadosNovo: DadosChamadoRapido = {
    contexto: ctx, pracaNome: linha?.praca ?? '', marcaNome: linha?.marca ?? '', uf: linha?.uf ?? null, horario, ...cadastros,
  }

  return (
    <Ctx.Provider value={valor}>
      <AutoAtualizar />
      <div className="min-h-dvh">
        {/* ---------------------------------------------------------------- topo */}
        <header className="sticky top-0 z-30 bg-bg/85 backdrop-blur-md">
          <div className="mx-auto flex h-[66px] max-w-[1600px] items-center gap-3 px-3 sm:px-5 lg:px-[22px]">
            <Link href={modulos.includes('inicio') ? '/inicio' : MODULOS[modulos[0]].href} className="flex shrink-0 items-center gap-2.5 font-display text-[16px] font-bold tracking-[-0.01em]">
              {/* eslint-disable-next-line @next/next/no-img-element -- logo da Connect (arquivo público, 256px) */}
              <img src="/logos/connect.png" alt="" width={30} height={30} className="size-[30px] shrink-0" />
              <span className="hidden whitespace-nowrap min-[1440px]:inline">Connect <span className="font-semibold text-soft">Controle</span></span>
              <span className="hidden flex-col text-[13px] leading-[1.05] xl:max-[1439px]:flex">Connect<span className="font-semibold text-soft">Controle</span></span>
            </Link>

            {/* pílula de navegação (desktop) */}
            <nav className="mx-auto hidden items-center gap-0.5 rounded-full bg-surface p-1 shadow-sombra lg:flex" aria-label="Principal">
              {naPilula.map((m) => {
                const { href, label, curto } = MODULOS[m]
                const on = ativo(href)
                return (
                  <Link key={m} href={href} title={label} className={`relative flex h-[34px] shrink-0 items-center rounded-full px-3.5 text-[13.5px] transition-colors lg:max-xl:px-2 xl:max-[1439px]:px-3 ${on ? 'font-semibold text-on-ink' : 'text-soft hover:text-fg'}`}>
                    {on && <motion.span layoutId="pilula-ativa" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
                    <span className="relative whitespace-nowrap">{curto ?? label}</span>
                  </Link>
                )
              })}
              {noMais.length > 0 && <MenuMais itens={noMais} ativo={ativo} />}
            </nav>

            <div className="ml-auto flex items-center gap-2 lg:ml-0">
              <button type="button" onClick={() => setPaletaAberta(true)} title="Buscar (Ctrl K)" aria-label="Buscar"
                className="hidden size-[38px] place-items-center rounded-full bg-surface text-soft shadow-sombra transition-colors hover:text-fg sm:grid lg:max-xl:hidden">
                <Search size={16} />
              </button>
              {/* quem só acompanha o painel (dono) não precisa escolher praça/marca de trabalho */}
              {usuario.papel !== 'visualizador' && <>
                <SeletorPraca linhas={linhas} atual={ctx} aoTrocar={trocarLinha} />
                <SeletorSite linhas={linhas} atual={ctx} aoTrocar={trocarLinha} todas={todasMarcas} />
              </>}
              {opera && !TELAS_COM_BOTAO_PROPRIO.some((t) => pathname.startsWith(t)) && (
                <button type="button" onClick={abrirNovo} data-testid="novo-chamado" title="Novo chamado (N)" aria-label="Novo chamado"
                  className="hidden h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-primary px-2.5 text-[13.5px] font-semibold text-on-primary shadow-[0_8px_18px_-8px_rgba(249,115,22,.7)] transition-[background,transform] hover:bg-primary-dark active:scale-[0.97] md:flex min-[1440px]:pl-3 min-[1440px]:pr-4">
                  <Plus size={17} strokeWidth={2.4} /> <span className="hidden min-[1440px]:inline">Novo</span>
                </button>
              )}
              <div className="max-sm:hidden"><MenuUsuario nome={usuario.nome} papel={usuario.papel} /></div>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1600px] px-3 pb-28 pt-1 sm:px-5 lg:px-[22px] lg:pb-8">{children}</main>


        {/* ---------------------------------------------------- barra flutuante (celular/tablet) */}
        <nav className="pb-safe fixed inset-x-3 bottom-3 z-30 flex h-16 items-center justify-around rounded-[22px] bg-[#141210] text-white shadow-float lg:hidden" aria-label="Principal">
          {modulos.slice(0, 2).map((m) => <ItemBarra key={m} m={m} on={ativo(MODULOS[m].href)} />)}
          {opera ? (
            <button type="button" onClick={abrirNovo} aria-label="Novo chamado" className="grid size-12 place-items-center rounded-2xl bg-primary text-[#141210] active:scale-95">
              <Plus size={24} strokeWidth={2.4} />
            </button>
          ) : modulos[2] ? <ItemBarra m={modulos[2]} on={ativo(MODULOS[modulos[2]].href)} /> : null}
          {modulos.slice(opera ? 2 : 3, opera ? 3 : 4).map((m) => <ItemBarra key={m} m={m} on={ativo(MODULOS[m].href)} />)}
          <button type="button" onClick={() => setMaisCelular(true)} className="flex flex-col items-center gap-0.5 text-[10.5px] opacity-60">
            <LayoutGrid size={20} strokeWidth={1.8} />Mais
          </button>
        </nav>
      </div>

      {/* menu "Mais" do celular */}
      <Gaveta aberta={maisCelular} aoFechar={() => setMaisCelular(false)} titulo="Menu" largura="max-w-[420px]">
        <div className="grid grid-cols-3 gap-2 p-4">
          {modulos.map((m) => {
            const { href, label, icone: Icone } = MODULOS[m]
            return (
              <Link key={m} href={href} onClick={() => setMaisCelular(false)}
                className={`flex flex-col items-center gap-1.5 rounded-2xl p-3 text-center text-[12px] ${ativo(href) ? 'bg-ink text-on-ink' : 'bg-chip text-fg'}`}>
                <Icone size={20} strokeWidth={1.8} />{label}
              </Link>
            )
          })}
        </div>
        <div className="flex gap-2 px-4 pb-4">
          <button type="button" onClick={trocarTema} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-chip py-3 text-[13px] text-soft">
            <Moon size={15} className="dark:hidden" /><Sun size={15} className="hidden dark:block" /><span className="dark:hidden">Tema escuro</span><span className="hidden dark:inline">Tema claro</span>
          </button>
          <form action={sair} className="flex-1"><button className="flex w-full items-center justify-center gap-2 rounded-full bg-chip py-3 text-[13px] text-soft"><LogOut size={15} /> Sair</button></form>
        </div>
        <p className="px-4 pb-5 text-center text-[12px] text-faint">{usuario.nome} · {PAPEL_LABEL[usuario.papel]}</p>
      </Gaveta>

      <PaletaComandos key={paletaAberta ? 'aberta' : 'fechada'} aberta={paletaAberta} aoFechar={() => setPaletaAberta(false)} linhas={linhas} atual={ctx}
        aoTrocarLinha={trocarLinha} aoNovo={opera ? abrirNovo : null}
        telas={modulos.map((m) => { const { href, label, icone: Icone } = MODULOS[m]; return { href, label, icone: <Icone size={16} /> } })} />

      <Gaveta aberta={novoAberto} aoFechar={() => setNovoAberto(false)} titulo="Novo chamado" fecharFora={false}
        confirmarFechar={() => (novoSujo ? 'Fechar sem salvar? O que foi digitado neste chamado vai se perder.' : null)}
        sub={
          <div className="mt-1.5 flex flex-wrap items-center gap-2" data-testid="base-novo-chamado">
            <span className="text-[12px] text-faint">Base do chamado</span>
            <SeletorPraca linhas={linhas} atual={ctx} aoTrocar={trocarLinha} alinhar="esquerda" />
            <SeletorSite linhas={linhas} atual={ctx} aoTrocar={trocarLinha} alinhar="esquerda" />
            {linha?.telefone && <span className="num text-[12px] text-faint">{linha.telefone}</span>}
          </div>
        }
        rodape={<BotaoSalvarChamado idForm="form-chamado-gaveta" salvando={salvando} />}>
        <ChamadoRapido key={`novo-${novoAberto}`} dados={dadosNovo} idForm="form-chamado-gaveta" aoMudarSalvando={setSalvando} aoMudarSujo={setNovoSujo}
          aoSalvar={(c, status) => {
            setNovoAberto(false)
            if (status === 'agendado') router.push(`/chamados?id=${c.id}&romaneio=1`)
            else if (status === 'aprovado') router.push(`/chamados?id=${c.id}&os=1`)
            else {
              toast(`${c.numero} criado`, { acao: { label: 'Abrir', fazer: () => router.push(`/chamados?id=${c.id}`) } })
              router.refresh()
            }
          }} />
      </Gaveta>
    </Ctx.Provider>
  )
}

function ItemBarra({ m, on }: { m: Modulo; on: boolean }) {
  const { href, label, curto, icone: Icone } = MODULOS[m]
  return (
    <Link href={href} className={`flex flex-col items-center gap-0.5 text-[10.5px] transition-opacity ${on ? 'opacity-100' : 'opacity-60'}`}>
      <Icone size={20} strokeWidth={on ? 2.2 : 1.8} className={on ? 'text-primary' : ''} />{curto ?? label}
    </Link>
  )
}

/* ------------------------------------------------------------------ popover genérico */
function usePopover() {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false) }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false)
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [aberto])
  return { aberto, setAberto, ref }
}

function Popover({ aberto, children, alinhar = 'direita', largura = 'w-64' }: { aberto: boolean; children: React.ReactNode; alinhar?: 'direita' | 'esquerda'; largura?: string }) {
  return (
    <AnimatePresence>
      {aberto && (
        <motion.div initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
          className={`absolute top-[calc(100%+8px)] z-40 ${alinhar === 'direita' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'} ${largura} overflow-hidden rounded-2xl bg-surface p-1.5 shadow-float`}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const itemMenu = 'flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13.5px] transition-colors hover:bg-chip'

function MenuMais({ itens, ativo }: { itens: Modulo[]; ativo: (href: string) => boolean }) {
  const { aberto, setAberto, ref } = usePopover()
  const algumAtivo = itens.some((m) => ativo(MODULOS[m].href))
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAberto(!aberto)}
        className={`relative flex h-[34px] items-center gap-1 rounded-full px-3.5 text-[13.5px] transition-colors ${algumAtivo ? 'font-semibold text-on-ink' : 'text-soft hover:text-fg'}`}>
        {algumAtivo && <motion.span layoutId="pilula-ativa" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
        <span className="relative">Mais</span><ChevronDown size={13} className="relative" />
      </button>
      <Popover aberto={aberto} largura="w-56">
        {itens.map((m) => {
          const { href, label, icone: Icone } = MODULOS[m]
          return (
            <Link key={m} href={href} onClick={() => setAberto(false)} className={`${itemMenu} ${ativo(href) ? 'font-semibold' : ''}`}>
              <Icone size={16} className="text-soft" />{label}
            </Link>
          )
        })}
      </Popover>
    </div>
  )
}

/** Pílula 1: praça (base) em que a atendente está. */
function SeletorPraca({ linhas, atual, aoTrocar, alinhar }: { linhas: Linha[]; atual: Contexto; aoTrocar: (c: Contexto) => void; alinhar?: 'direita' | 'esquerda' }) {
  const { aberto, setAberto, ref } = usePopover()
  const pracas = linhas.filter((l, i, a) => a.findIndex((x) => x.praca_id === l.praca_id) === i)
  const atualP = pracas.find((p) => p.praca_id === atual.praca_id)
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAberto(!aberto)} data-testid="seletor-praca" title="Trocar de praça"
        className="flex h-[38px] items-center gap-2 rounded-full bg-surface pl-3 pr-2.5 text-[13px] font-semibold shadow-sombra transition-colors hover:bg-hover">
        <MapPin size={14} className="text-primary" />
        <span className="max-w-[120px] truncate sm:max-w-none lg:max-xl:max-w-[84px]">{atualP?.praca ?? 'Praça'}</span>
        <ChevronDown size={14} className={`text-soft transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>
      <Popover aberto={aberto} largura="w-60" alinhar={alinhar}>
        <p className="px-3 pb-1 pt-2 font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">Praça</p>
        {pracas.map((p) => {
          const on = p.praca_id === atual.praca_id
          return (
            <button key={p.praca_id} type="button" className={`${itemMenu} ${on ? 'font-semibold' : ''}`}
              onClick={() => {
                setAberto(false)
                if (on) return
                const mesmaMarca = linhas.find((l) => l.praca_id === p.praca_id && l.marca_id === atual.marca_id)
                const primeira = linhas.find((l) => l.praca_id === p.praca_id)!
                aoTrocar({ praca_id: p.praca_id, marca_id: (mesmaMarca ?? primeira).marca_id })
              }}>
              <span className="flex-1">{p.praca}</span>
              <span className="text-[11.5px] text-faint">{p.uf}</span>
              {on && <Check size={15} className="text-primary" />}
            </button>
          )
        })}
      </Popover>
    </div>
  )
}

/** Pílula 2: site (marca) da praça — alterna SOS / Rápido com a cor de cada uma. */
function SeletorSite({ linhas, atual, aoTrocar, alinhar, todas }: {
  linhas: Linha[]; atual: Contexto; aoTrocar: (c: Contexto, todas?: boolean) => void; alinhar?: 'direita' | 'esquerda'
  /** mostra a opção "Todas" (topo); undefined = só uma marca (novo chamado) */
  todas?: boolean
}) {
  const { aberto, setAberto, ref } = usePopover()
  const sites = linhas.filter((l) => l.praca_id === atual.praca_id)
  const atualS = sites.find((s) => s.marca_id === atual.marca_id)
  const comTodas = todas !== undefined && sites.length > 1
  const emTodas = comTodas && !!todas
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAberto(!aberto)} data-testid="seletor-site" title={emTodas ? 'Todas as marcas' : atualS?.telefone ? `${atualS.marca} · ${atualS.telefone}` : 'Trocar de site'}
        className="flex h-[38px] items-center gap-2 rounded-full bg-surface pl-3 pr-2.5 text-[13px] font-semibold shadow-sombra transition-colors hover:bg-hover">
        {emTodas ? (
          <span className="flex -space-x-0.5">{sites.map((s) => <span key={s.marca_id} className="size-2 rounded-full ring-2 ring-surface" style={{ background: s.cor ?? undefined }} />)}</span>
        ) : (
          <span className="size-2 rounded-full" style={{ background: atualS?.cor ?? undefined, boxShadow: `0 0 0 3px color-mix(in srgb, ${atualS?.cor ?? 'transparent'} 25%, transparent)` }} />
        )}
        <span>{emTodas ? 'Todas' : atualS?.marca ?? 'Site'}</span>
        <ChevronDown size={14} className={`text-soft transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>
      <Popover aberto={aberto} largura="w-60" alinhar={alinhar}>
        <p className="px-3 pb-1 pt-2 font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">Marca</p>
        {sites.map((s) => {
          const on = !emTodas && s.marca_id === atual.marca_id
          return (
            <button key={s.marca_id} type="button" className={`${itemMenu} ${on ? 'font-semibold' : ''}`}
              onClick={() => { setAberto(false); if (!on) aoTrocar({ praca_id: s.praca_id, marca_id: s.marca_id }, comTodas ? false : undefined) }}>
              <span className="size-2 rounded-full" style={{ background: s.cor ?? undefined }} />
              <span className="flex-1">{s.marca}</span>
              {s.telefone && <span className="num text-[11.5px] text-faint">{s.telefone}</span>}
              {on && <Check size={15} className="text-primary" />}
            </button>
          )
        })}
        {comTodas && (
          <button type="button" className={`${itemMenu} ${emTodas ? 'font-semibold' : ''}`} data-testid="site-todas"
            onClick={() => { setAberto(false); if (!emTodas) aoTrocar(atual, true) }}>
            <span className="flex -space-x-0.5">{sites.map((s) => <span key={s.marca_id} className="size-2 rounded-full ring-2 ring-surface" style={{ background: s.cor ?? undefined }} />)}</span>
            <span className="flex-1">Todas ({sites.map((s) => s.marca).join(' + ')})</span>
            {emTodas && <Check size={15} className="text-primary" />}
          </button>
        )}
      </Popover>
    </div>
  )
}

function trocarTema() {
  const novo = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset.theme = novo
  try { localStorage.setItem('cc-tema', novo) } catch {}
}

function MenuUsuario({ nome, papel }: { nome: string; papel: Papel }) {
  const { aberto, setAberto, ref } = usePopover()
  const iniciais = nome.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAberto(!aberto)} aria-label="Menu da conta"
        className="grid size-[38px] place-items-center rounded-full bg-[#141210] font-display text-[12px] font-semibold text-white ring-2 ring-transparent transition hover:ring-primary/40 dark:bg-[#2a282f]">
        {iniciais}
      </button>
      <Popover aberto={aberto} largura="w-60">
        <div className="px-3 pb-2 pt-2">
          <p className="truncate text-[13.5px] font-semibold">{nome}</p>
          <p className="text-[12px] text-faint">{PAPEL_LABEL[papel]}</p>
        </div>
        <button type="button" onClick={trocarTema} className={itemMenu}>
          <Moon size={16} className="text-soft dark:hidden" /><Sun size={16} className="hidden text-soft dark:block" />
          <span className="dark:hidden">Tema escuro</span><span className="hidden dark:inline">Tema claro</span>
        </button>
        <form action={sair}><button className={itemMenu}><LogOut size={16} className="text-soft" />Sair</button></form>
      </Popover>
    </div>
  )
}
