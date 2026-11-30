'use client'

import { ABAS, type Aba } from './abas'

import { useMemo, useRef, useState, useTransition, type CSSProperties } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, Clock, ExternalLink, FileText, MapPin, Plus, RotateCcw, UserPlus, X } from 'lucide-react'
import { editarDadosOs, editarMarca, editarPraca, editarSite, editarUsuario, salvarHorario, salvarModeloRomaneio, vincularUsuario } from '@/app/actions/config'
import { Gaveta } from '@/components/Gaveta'
import { useToast } from '@/components/Toast'
import { Bolha, selecionarNaUrl } from '@/components/peek'
import { btn, Cabecalho, Campo, Iniciais, inputCls, Ponto, Rotulo, textareaCls } from '@/components/ui'
import { PAPEL_LABEL } from '@/lib/permissoes'
import { montaRomaneio, ROMANEIO_PADRAO, type DadosRomaneio } from '@/lib/domain/romaneio'
import { formataTelefone, mascaraTelefone } from '@/lib/domain/telefone'
import { TURNO_LABEL, turnoDe } from '@/lib/domain/turno'
import type { CampoDadosOs, DadosOsSite, SiteConfig, Usuario } from '@/lib/db/config'
import type { HorarioComercial, Marca, Papel, Praca } from '@/lib/types'
import { Editavel, InterruptorSalvo } from './Editavel'


export interface TelaConfigProps {
  abaInicial: Aba
  usuarios: Usuario[]
  /** a função usuarios_da_empresa (0003) existe? sem ela não há e-mail */
  comEmail: boolean
  /** id do usuário logado (não pode tirar o próprio acesso) */
  eu: string
  marcas: Marca[]
  pracas: Praca[]
  sites: SiteConfig[]
  horario: HorarioComercial
  romaneioModelo: string | null
  /** yyyy-mm-dd, para o exemplo do romaneio */
  hoje: string
}

const PAPEIS: Papel[] = ['master', 'coordenador', 'atendente', 'financeiro', 'visualizador']
const PAPEL_COR: Record<Papel, string> = {
  master: 'var(--foreground)',
  atendente: 'var(--st-agendado)',
  financeiro: 'var(--st-executado)',
  visualizador: 'var(--st-chamado)',
  coordenador: 'var(--st-no_local)',
}
const PLURAL: Record<Papel, string> = { master: 'masters', atendente: 'atendentes', financeiro: 'financeiros', visualizador: 'visualizadores', coordenador: 'coordenadoras' }
const PAPEL_DICA: Record<Papel, string> = {
  master: 'Tudo, inclusive usuários, técnicos e configurações.',
  atendente: 'Chamados, agenda, orçamentos, clientes e OS da linha em que está.',
  financeiro: 'Financeiro, pagamento de OS, comissões, notas e relatórios.',
  visualizador: 'Só olha o painel e os relatórios.',
  coordenador: 'Vê chamados, agenda, OS, painel e relatórios de todas as bases, sem criar nem alterar.',
}

type Ok = { ok: true } | { ok: false; erro: string }
const ok = (r: { ok: boolean; erro?: string }): Ok => (r.ok ? { ok: true } : { ok: false, erro: r.erro ?? 'Erro' })

export function TelaConfig(p: TelaConfigProps) {
  const [aba, setAba] = useState<Aba>(p.abaInicial)
  const trocar = (a: Aba) => { setAba(a); selecionarNaUrl(a === 'usuarios' ? null : a, 'aba') }

  return (
    <div className="flex flex-col">
      <Cabecalho titulo="Configurações" sub="Quem usa o sistema, como a rede está montada e o horário comercial." />
      <div className="no-scrollbar -mx-3 mb-4 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        <div role="tablist" aria-label="Seções" className="inline-flex rounded-full bg-surface p-1 shadow-sombra">
          {ABAS.map((a) => {
            const on = a.v === aba
            return (
              <button key={a.v} role="tab" type="button" aria-selected={on} onClick={() => trocar(a.v)}
                ref={on ? (el) => el?.scrollIntoView({ inline: 'nearest', block: 'nearest' }) : undefined}
                className={`relative flex h-[34px] items-center whitespace-nowrap rounded-full px-4 text-[13.5px] transition-colors ${on ? 'font-semibold text-on-ink' : 'text-soft hover:text-fg'}`}>
                {on && <motion.span layoutId="aba-config" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
                <span className="relative">{a.l}</span>
              </button>
            )
          })}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={aba} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}>
          {aba === 'usuarios' && <AbaUsuarios usuarios={p.usuarios} comEmail={p.comEmail} eu={p.eu} />}
          {aba === 'marcas' && <AbaMarcas marcas={p.marcas} />}
          {aba === 'pracas' && <AbaPracas pracas={p.pracas} sites={p.sites} marcas={p.marcas} />}
          {aba === 'horario' && <AbaHorario horario={p.horario} modelo={p.romaneioModelo} hoje={p.hoje} marca={p.marcas[0]?.nome_curto ?? 'SOS'} praca={p.pracas[0]?.nome ?? 'Rio de Janeiro'} />}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

/* ------------------------------------------------------------------ usuários */

function PapelPill({ papel }: { papel: Papel }) {
  return <span className="pill" style={{ '--st': PAPEL_COR[papel] } as CSSProperties}>{PAPEL_LABEL[papel]}</span>
}

function AbaUsuarios({ usuarios, comEmail, eu }: { usuarios: Usuario[]; comEmail: boolean; eu: string }) {
  const toast = useToast()
  const [convidar, setConvidar] = useState(false)
  const [, start] = useTransition()
  const [papeis, setPapeis] = useState<Record<string, Papel>>({})
  const ativos = usuarios.filter((u) => u.ativo).length
  const porPapel = PAPEIS.map((pp) => ({ pp, n: usuarios.filter((u) => u.ativo && (papeis[u.id] ?? u.papel) === pp).length }))

  const mudarPapel = (u: Usuario, papel: Papel) => {
    const antes = papeis[u.id] ?? u.papel
    setPapeis((x) => ({ ...x, [u.id]: papel }))
    start(async () => {
      const r = await editarUsuario(u.id, { papel })
      if (!r.ok) { setPapeis((x) => ({ ...x, [u.id]: antes })); toast(r.erro, { tipo: 'erro' }); return }
      toast(`${u.nome} agora é ${PAPEL_LABEL[papel].toLowerCase()}`)
    })
  }

  return (
    <section className="rounded-[26px] bg-surface shadow-sombra">
      <header className="flex flex-wrap items-end gap-3 px-5 pb-2 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 className="font-display text-[20px] font-bold tracking-[-0.025em]">Usuários</h2>
          <p className="mt-0.5 text-[12.5px] text-soft">
            <span className="num">{ativos} com acesso</span>
            {porPapel.filter((x) => x.n).map((x) => <span key={x.pp} className="num"> · {x.n} {x.n > 1 ? PLURAL[x.pp] : PAPEL_LABEL[x.pp].toLowerCase()}</span>)}
          </p>
        </div>
        <button type="button" className={`${btn.primario} ml-auto`} onClick={() => setConvidar(true)}><UserPlus size={16} /> Convidar usuário</button>
      </header>

      <div className="hidden grid-cols-[36px_minmax(0,1.4fr)_170px_minmax(0,1fr)_56px] gap-3.5 px-[34px] pb-1.5 pt-3 text-[11px] font-medium text-faint md:grid">
        <span /><span>Pessoa</span><span>Papel</span><span>Último acesso</span><span className="text-right">Ativo</span>
      </div>
      <ul className="flex flex-col gap-px px-2 pb-3 sm:px-3.5">
        {usuarios.map((u) => {
          const papel = papeis[u.id] ?? u.papel
          const souEu = u.id === eu
          return (
            <li key={u.id} className={`grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-2xl px-2.5 py-2.5 transition-colors hover:bg-surface-2 md:grid-cols-[36px_minmax(0,1.4fr)_170px_minmax(0,1fr)_56px] md:gap-x-3.5 ${u.ativo ? '' : 'opacity-55'}`}>
              <Iniciais nome={u.nome} cor={PAPEL_COR[papel]} />
              <span className="min-w-0">
                <b className="flex items-center gap-2 text-[14px] font-semibold"><span className="truncate">{u.nome}</span>{souEu && <span className="rounded-full bg-chip px-2 py-px text-[11px] font-medium text-soft">você</span>}</b>
                <span className="block truncate text-[12px] text-soft">{u.email ?? (comEmail ? 'sem e-mail' : PAPEL_DICA[papel])}</span>
              </span>
              <span className="col-start-2 row-start-2 md:col-start-auto md:row-start-auto">
                {souEu ? <PapelPill papel={papel} /> : (
                  <label className="pill relative cursor-pointer focus-within:ring-2 focus-within:ring-primary/40" style={{ '--st': PAPEL_COR[papel], paddingRight: 22 } as CSSProperties}>
                    {PAPEL_LABEL[papel]}
                    <svg aria-hidden width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"><path d="m6 9 6 6 6-6" /></svg>
                    <select value={papel} onChange={(e) => mudarPapel(u, e.target.value as Papel)} aria-label={`Papel de ${u.nome}`}
                      className="absolute inset-0 cursor-pointer appearance-none opacity-0">
                      {PAPEIS.map((pp) => <option key={pp} value={pp}>{PAPEL_LABEL[pp]}</option>)}
                    </select>
                  </label>
                )}
              </span>
              <span className="hidden text-[12.5px] text-soft md:block">{u.ultimo_acesso ? acessoEm(u.ultimo_acesso) : comEmail ? 'nunca entrou' : '—'}</span>
              <span className="row-span-2 flex justify-end md:row-span-1">
                <InterruptorSalvo ligado={u.ativo} rotulo={`Acesso de ${u.nome}`} desabilitado={souEu}
                  aoSalvar={async (v) => { const r = ok(await editarUsuario(u.id, { ativo: v })); if (r.ok) toast(v ? `${u.nome} voltou a ter acesso` : `${u.nome} não entra mais`); return r }} />
              </span>
            </li>
          )
        })}
      </ul>
      {!comEmail && (
        <p className="border-t border-line px-6 py-3.5 text-[12px] text-faint">
          E-mail e último acesso aparecem depois da atualização 0003 do banco.
        </p>
      )}
      <Convidar aberto={convidar} aoFechar={() => setConvidar(false)} />
    </section>
  )
}

function acessoEm(iso: string): string {
  const d = new Date(iso)
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(d).replace(',', ' às')
}

function Passo({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[28px_minmax(0,1fr)] gap-3">
      <span className="grid size-7 place-items-center rounded-full bg-ink font-display text-[12.5px] font-bold text-on-ink">{n}</span>
      <div className="min-w-0 pt-0.5">
        <p className="text-[14px] font-semibold">{titulo}</p>
        <div className="mt-1 text-[13px] leading-relaxed text-soft">{children}</div>
      </div>
    </li>
  )
}

function Convidar({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [email, setEmail] = useState('')
  const [nome, setNome] = useState('')
  const [papel, setPapel] = useState<Papel>('atendente')

  const liberar = () => start(async () => {
    const r = await vincularUsuario(email, nome, papel)
    if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
    toast(`${nome || email} liberado como ${PAPEL_LABEL[papel].toLowerCase()}`)
    setEmail(''); setNome(''); setPapel('atendente')
    aoFechar()
  })

  return (
    <Gaveta aberta={aberto} aoFechar={aoFechar} titulo="Convidar usuário" sub="Leva uns 2 minutos." largura="max-w-[560px]"
      rodape={
        <div className="flex items-center justify-end gap-2">
          <button type="button" className={btn.fantasma} onClick={aoFechar}>Fechar</button>
          <button type="submit" form="form-convite" className={btn.primario} disabled={pendente || !email.trim()}>{pendente ? 'Liberando…' : 'Liberar acesso'}</button>
        </div>
      }>
      <ol className="flex flex-col gap-5 px-6 py-5">
        <Passo n={1} titulo="Crie o login no Supabase">
          Abra o painel do Supabase → <b className="font-semibold text-fg">Authentication</b> → <b className="font-semibold text-fg">Users</b> → <b className="font-semibold text-fg">Add user</b> → <b className="font-semibold text-fg">Create new user</b>.
          Informe o e-mail da pessoa, uma senha provisória e marque <b className="font-semibold text-fg">Auto Confirm User</b>.
          <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="mt-1.5 flex w-fit items-center gap-1 font-semibold text-primary-ink hover:underline">Abrir o Supabase <ExternalLink size={12} /></a>
        </Passo>
        <Passo n={2} titulo="Libere o acesso aqui">
          Use o mesmo e-mail. O perfil é criado na hora com o nome e o papel escolhidos.
          <form id="form-convite" className="mt-3 grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); liberar() }}>
            <Campo label="E-mail" className="col-span-2"><input className={inputCls} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@empresa.com.br" /></Campo>
            <Campo label="Nome" className="col-span-2"><input className={inputCls} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Como aparece nos chamados" /></Campo>
            <div className="col-span-2 flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-soft">Papel</span>
              <div className="grid grid-cols-2 gap-2">
                {PAPEIS.map((pp) => (
                  <button key={pp} type="button" onClick={() => setPapel(pp)}
                    className={`rounded-2xl px-3 py-2.5 text-left transition-[background,box-shadow] ${papel === pp ? 'bg-surface shadow-[0_0_0_2px_var(--foreground)]' : 'bg-chip hover:bg-hover'}`}>
                    <span className="flex items-center gap-1.5 text-[13px] font-semibold text-fg"><Ponto cor={PAPEL_COR[pp]} />{PAPEL_LABEL[pp]}</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-soft">{PAPEL_DICA[pp]}</span>
                  </button>
                ))}
              </div>
            </div>
          </form>
        </Passo>
        <Passo n={3} titulo="Passe o acesso para a pessoa">
          Mande o endereço do sistema, o e-mail e a senha provisória. Se ela sair da equipe, é só desligar o acesso na lista — o histórico fica.
        </Passo>
      </ol>
    </Gaveta>
  )
}

/* ------------------------------------------------------------------ marcas */

function AbaMarcas({ marcas }: { marcas: Marca[] }) {
  return (
    <div className="grid gap-3.5 md:grid-cols-2">
      {marcas.map((m) => <CartaoMarca key={m.id} m={m} />)}
      <p className="px-2 text-[12.5px] leading-relaxed text-soft md:col-span-2">
        O chamado guarda a marca, não o nome: se a <b className="font-semibold text-fg">Desentope Rápido</b> virar <b className="font-semibold text-fg">Preço Bom</b>, é só trocar aqui
        e todo o histórico, os relatórios e o romaneio passam a mostrar o nome novo.
      </p>
    </div>
  )
}

function CartaoMarca({ m }: { m: Marca }) {
  const toast = useToast()
  const [cor, setCor] = useState(m.cor ?? '#f97316')
  const [nome, setNome] = useState(m.nome_curto)
  const [pendente, start] = useTransition()
  const salvarCor = (c: string) => start(async () => {
    const r = await editarMarca(m.id, { cor: c })
    if (!r.ok) { setCor(m.cor ?? '#f97316'); toast(r.erro, { tipo: 'erro' }) }
  })
  return (
    <section className={`rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6 ${m.ativo ? '' : 'opacity-60'}`}>
      <div className="flex items-start gap-4">
        <label className="relative grid size-14 shrink-0 cursor-pointer place-items-center rounded-[18px] transition-transform active:scale-95" style={{ background: `color-mix(in srgb, ${cor} 14%, transparent)` }} title="Trocar cor">
          <span className="size-6 rounded-full shadow-[0_0_0_3px_var(--surface),0_0_0_4px_color-mix(in_srgb,var(--foreground)_10%,transparent)]" style={{ background: cor }} />
          <input type="color" value={cor} disabled={pendente} onChange={(e) => setCor(e.target.value)} onBlur={(e) => e.target.value !== m.cor && salvarCor(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0" aria-label={`Cor da marca ${m.nome}`} />
        </label>
        <div className="min-w-0 flex-1">
          <Rotulo>{m.ativo ? `Marca ${m.ordem}` : 'Marca inativa'}</Rotulo>
          <p className="mt-0.5 truncate font-display text-[22px] font-bold leading-tight tracking-[-0.025em]">{m.nome}</p>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_120px] gap-x-6 gap-y-2">
        <Editavel rotulo="Nome completo" valor={m.nome} aoSalvar={async (v) => ok(await editarMarca(m.id, { nome: v }))} />
        <Editavel rotulo="Nome curto" valor={m.nome_curto} aoSalvar={async (v) => { const r = ok(await editarMarca(m.id, { nome_curto: v })); if (r.ok) setNome(v.trim()); return r }} />
      </div>
      <div className="mt-4 flex items-center gap-2 rounded-2xl bg-surface-2 px-3.5 py-2.5 text-[12px] text-soft shadow-[inset_0_0_0_1px_var(--border)]">
        Aparece assim no topo:
        <span className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-full bg-surface px-3 text-[13px] font-semibold text-fg shadow-sombra">
          <Ponto cor={cor} /> {nome}
        </span>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ praças */

function AbaPracas({ pracas, sites, marcas }: { pracas: Praca[]; sites: SiteConfig[]; marcas: Marca[] }) {
  return (
    <div className="grid gap-3.5 xl:grid-cols-2">
      {pracas.map((p) => <CartaoPraca key={p.id} p={p} sites={sites.filter((s) => s.praca_id === p.id)} marcas={marcas} />)}
    </div>
  )
}

function CartaoPraca({ p, sites, marcas }: { p: Praca; sites: SiteConfig[]; marcas: Marca[] }) {
  const toast = useToast()
  const [cidades, setCidades] = useState(p.cidades)
  const [base, setBase] = useState(p.cidades)
  if (p.cidades !== base) { setBase(p.cidades); setCidades(p.cidades) }
  const [nova, setNova] = useState('')
  const [, start] = useTransition()
  const salvarCidades = (lista: string[]) => {
    const antes = cidades
    setCidades(lista)
    start(async () => {
      const r = await editarPraca(p.id, { cidades: lista })
      if (!r.ok) { setCidades(antes); toast(r.erro, { tipo: 'erro' }) }
    })
  }
  const adicionar = () => {
    const c = nova.trim()
    if (!c) return
    setNova('')
    if (cidades.some((x) => x.toLowerCase() === c.toLowerCase())) return
    salvarCidades([...cidades, c])
  }
  const linhas = marcas.map((m) => ({ m, s: sites.find((s) => s.marca_id === m.id) })).filter((x) => x.s)

  return (
    <section className={`rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6 ${p.ativo ? '' : 'opacity-60'}`}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-chip text-soft"><MapPin size={18} /></span>
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_56px] gap-x-5">
          <Editavel rotulo="Praça" valor={p.nome} aoSalvar={async (v) => ok(await editarPraca(p.id, { nome: v }))} inputClassName="font-display text-[17px] font-bold tracking-[-0.02em]" />
          <Editavel rotulo="UF" valor={p.uf ?? ''} formatar={(v) => v.toUpperCase().slice(0, 2)} aoSalvar={async (v) => ok(await editarPraca(p.id, { uf: v }))} />
        </div>
      </div>

      <div className="mt-4">
        <p className="mb-2 text-[11.5px] text-faint">Telefone de cada site</p>
        {linhas.length === 0 ? <p className="text-[12.5px] text-faint">Nenhum site nesta praça.</p> : (
          <ul className="flex flex-col gap-1.5">
            {linhas.map(({ m, s }) => (
              <li key={s!.id} className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl bg-surface-2 py-1 pl-3.5 pr-3 shadow-[inset_0_0_0_1px_var(--border)]">
                <span className="flex min-w-0 items-center gap-2 text-[13px] font-semibold"><Ponto cor={m.cor} /><span className="truncate">{m.nome_curto}</span></span>
                <Editavel valor={formataTelefone(s!.telefone) || (s!.telefone ?? '')} tipo="tel" placeholder="sem telefone" formatar={mascaraTelefone}
                  aoSalvar={async (v) => ok(await editarSite(s!.id, { telefone: v }))} />
                <InterruptorSalvo ligado={s!.ativo} rotulo={`Site ${m.nome_curto} em ${p.nome} ativo`} aoSalvar={async (v) => ok(await editarSite(s!.id, { ativo: v }))} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {linhas.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-[11.5px] text-faint">Cabeçalho da ordem de serviço <span className="text-faint/80">· sai na OS impressa e no link de assinatura</span></p>
          <div className="flex flex-col gap-1.5">
            {linhas.map(({ m, s }) => <CabecalhoOs key={s!.id} site={s!} marca={m} />)}
          </div>
        </div>
      )}

      <div className="mt-4">
        <p className="mb-2 text-[11.5px] text-faint">Cidades atendidas <span className="text-faint/80">· sugerem a praça pelo CEP</span></p>
        <div className="flex flex-wrap gap-1.5">
          <AnimatePresence initial={false}>
            {cidades.map((c) => (
              <motion.span key={c} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                className="inline-flex h-8 items-center gap-1 rounded-full bg-chip pl-3 pr-1 text-[12.5px]">
                {c}
                <button type="button" aria-label={`Tirar ${c}`} onClick={() => salvarCidades(cidades.filter((x) => x !== c))}
                  className="grid size-6 place-items-center rounded-full text-faint transition-colors hover:bg-surface hover:text-negative"><X size={12} /></button>
              </motion.span>
            ))}
          </AnimatePresence>
          <form className="relative" onSubmit={(e) => { e.preventDefault(); adicionar() }}>
            <Plus size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input value={nova} onChange={(e) => setNova(e.target.value)} onBlur={adicionar} placeholder="Adicionar cidade"
              className="h-8 w-[150px] rounded-full bg-transparent pl-7 pr-3 text-[12.5px] outline-none shadow-[inset_0_0_0_1px_var(--border-strong)] transition-shadow placeholder:text-faint focus:shadow-[inset_0_0_0_1px_var(--primary),0_0_0_3px_var(--primary-soft)]" />
          </form>
        </div>
      </div>
    </section>
  )
}

const CAMPOS_OS: { c: CampoDadosOs; l: string; ph: string; tipo?: 'text' | 'email' | 'url'; largo?: boolean }[] = [
  { c: 'razao', l: 'Razão social', ph: 'Nome da empresa na OS', largo: true },
  { c: 'cnpj', l: 'CNPJ', ph: '00.000.000/0001-00' },
  { c: 'telefones', l: 'Telefones', ph: '(00) 00000-0000, (00) 0000-0000' },
  { c: 'endereco', l: 'Endereço', ph: 'Rua, número - bairro - cidade/UF', largo: true },
  { c: 'email', l: 'E-mail', ph: 'contato@empresa.com.br', tipo: 'email' },
  { c: 'site', l: 'Site', ph: 'www.empresa.com.br', tipo: 'url' },
  { c: 'rodape', l: 'Rodapé', ph: 'Texto no fim da OS (padrão: razão social)', largo: true },
]

/** Dados do cabeçalho da OS de um site (praça × marca), editáveis no lugar. */
function CabecalhoOs({ site, marca }: { site: SiteConfig; marca: Marca }) {
  const [aberto, setAberto] = useState(false)
  const [dados, setDados] = useState<DadosOsSite>(site.dados_os ?? {})
  const [base, setBase] = useState(site.dados_os)
  if (site.dados_os !== base) { setBase(site.dados_os); setDados(site.dados_os ?? {}) }
  const preenchidos = CAMPOS_OS.filter((x) => dados[x.c]?.trim()).length
  const resumo = [dados.razao, dados.cnpj].filter(Boolean).join(' · ')

  return (
    <div className="rounded-2xl bg-surface-2 shadow-[inset_0_0_0_1px_var(--border)]">
      <button type="button" onClick={() => setAberto((a) => !a)} aria-expanded={aberto}
        className="grid w-full grid-cols-[96px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl py-2.5 pl-3.5 pr-3 text-left transition-colors hover:bg-hover">
        <span className="flex min-w-0 items-center gap-2 text-[13px] font-semibold"><Ponto cor={marca.cor} /><span className="truncate">{marca.nome_curto}</span></span>
        <span className="flex min-w-0 items-center gap-2 text-[12.5px]">
          <FileText size={13} className="shrink-0 text-faint" />
          <span className={`truncate ${resumo ? 'text-fg' : 'text-faint'}`}>{resumo || 'Cabeçalho a preencher'}</span>
        </span>
        <span className="flex items-center gap-2 text-[11.5px] text-faint">
          <span className="num hidden sm:inline">{preenchidos}/{CAMPOS_OS.length}</span>
          <motion.span animate={{ rotate: aberto ? 180 : 0 }} transition={{ duration: 0.18 }}><ChevronDown size={15} /></motion.span>
        </span>
      </button>
      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }} className="overflow-hidden">
            <div className="grid grid-cols-1 gap-x-5 gap-y-2 px-3.5 pb-3.5 pt-1 sm:grid-cols-2">
              {CAMPOS_OS.map((x) => (
                <Editavel key={x.c} rotulo={x.l} valor={dados[x.c] ?? ''} placeholder={x.ph} tipo={x.tipo}
                  className={x.largo ? 'sm:col-span-2' : ''}
                  aoSalvar={async (v) => {
                    const r = await editarDadosOs(site.id, x.c, v)
                    if (r.ok) setDados((d) => ({ ...d, [x.c]: v.replace(/\s+/g, ' ').trim() || undefined }))
                    return ok(r)
                  }} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ------------------------------------------------------------------ horário e romaneio */

const DIAS = [
  { v: 1, l: 'Seg' }, { v: 2, l: 'Ter' }, { v: 3, l: 'Qua' }, { v: 4, l: 'Qui' }, { v: 5, l: 'Sex' }, { v: 6, l: 'Sáb' }, { v: 7, l: 'Dom' },
]
/** "0830" → "08:30" enquanto digita (24 h, sem AM/PM) */
function mascaraHora(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 4)
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`
}
const CAMPOS = ['ficha', 'cliente', 'telefone', 'problema', 'endereco', 'link_mapa', 'empresa', 'praca', 'data', 'hora', 'tecnico', 'atendente', 'observacoes']

function AbaHorario({ horario, modelo, hoje, marca, praca }: { horario: HorarioComercial; modelo: string | null; hoje: string; marca: string; praca: string }) {
  const toast = useToast()
  const [h, setH] = useState<HorarioComercial>(horario)
  const [salvandoH, startH] = useTransition()
  const [texto, setTexto] = useState(modelo || ROMANEIO_PADRAO)
  const [salvandoR, startR] = useTransition()
  const area = useRef<HTMLTextAreaElement>(null)

  const mudouH = h.inicio !== horario.inicio || h.fim !== horario.fim || [...h.dias].sort().join() !== [...horario.dias].sort().join()
  const mudouR = texto.trim() !== (modelo || ROMANEIO_PADRAO).trim()
  const dia = (v: number) => setH((x) => ({ ...x, dias: x.dias.includes(v) ? x.dias.filter((d) => d !== v) : [...x.dias, v].sort((a, b) => a - b) }))

  // exemplos de turno com o horário em edição
  const exemplos = useMemo(() => {
    const base = new Date(`${hoje}T12:00:00Z`)
    const dow = base.getUTCDay() || 7
    const doDia = (iso: number) => new Date(base.getTime() + ((iso - dow + 7) % 7) * 86400000).toISOString().slice(0, 10)
    const util = h.dias[0] ?? 1
    const fora = [1, 2, 3, 4, 5, 6, 7].find((d) => !h.dias.includes(d))
    return [
      { rot: `${DIAS[util - 1].l} 10:00`, turno: turnoDe(doDia(util), '10:00', h) },
      { rot: `${DIAS[util - 1].l} 21:30`, turno: turnoDe(doDia(util), '21:30', h) },
      ...(fora ? [{ rot: `${DIAS[fora - 1].l} 10:00`, turno: turnoDe(doDia(fora), '10:00', h) }] : []),
    ]
  }, [h, hoje])

  const exemplo: DadosRomaneio = {
    numero: 'CH-006925', marca, praca, agendado_data: hoje, agendado_hora: '09:00', cliente: 'Mariana Costa', telefone: '21981000000',
    logradouro: 'Rua Barata Ribeiro', numero_endereco: '100', complemento: 'ap 200', bairro: 'Copacabana', cidade: 'Rio de Janeiro', uf: 'RJ', cep: '22041-001',
    referencia: null, problema: 'Pia da cozinha', observacoes: 'Portaria fecha às 18h', tecnico: 'Ricardo', atendente: 'Ana Julia',
  }
  const previa = montaRomaneio(exemplo, texto || ROMANEIO_PADRAO).replace(/https:\/\/www\.google\.com\/maps\S+/, 'maps.google.com/…')

  const inserir = (campo: string) => {
    const el = area.current
    const tag = `{${campo}}`
    if (!el) { setTexto((t) => t + tag); return }
    const { selectionStart: a, selectionEnd: b } = el
    const novo = texto.slice(0, a) + tag + texto.slice(b)
    setTexto(novo)
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + tag.length, a + tag.length) })
  }

  return (
    <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      {/* horário comercial */}
      <section className="rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-chip text-soft"><Clock size={18} /></span>
          <div className="min-w-0">
            <h2 className="font-display text-[18px] font-bold tracking-[-0.02em]">Horário comercial</h2>
            <p className="mt-0.5 text-[12.5px] text-soft">Define o turno automático de cada chamado: fora dos dias vira fim de semana; fora do horário, noite.</p>
          </div>
        </div>

        <p className="mb-2 mt-5 text-[12px] font-medium text-soft">Dias de atendimento comercial</p>
        <div className="flex flex-wrap gap-1.5">
          {DIAS.map((d) => {
            const on = h.dias.includes(d.v)
            return (
              <button key={d.v} type="button" aria-pressed={on} onClick={() => dia(d.v)}
                className={`relative h-10 min-w-[52px] rounded-full px-3.5 text-[13px] transition-[color,box-shadow] ${on ? 'font-semibold text-on-ink' : 'text-faint shadow-[inset_0_0_0_1px_var(--border-strong)] hover:text-fg'}`}>
                {on && <motion.span layoutId={`dia-${d.v}`} className="absolute inset-0 rounded-full bg-ink shadow-[inset_0_0_0_1px_var(--border-strong)]" initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.16 }} />}
                <span className="relative">{d.l}</span>
              </button>
            )
          })}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:max-w-[320px]">
          <Campo label="Começa"><input inputMode="numeric" placeholder="08:00" className={`${inputCls} num text-center text-[15px] font-semibold`} value={h.inicio} onChange={(e) => setH((x) => ({ ...x, inicio: mascaraHora(e.target.value) }))} /></Campo>
          <Campo label="Termina"><input inputMode="numeric" placeholder="18:00" className={`${inputCls} num text-center text-[15px] font-semibold`} value={h.fim} onChange={(e) => setH((x) => ({ ...x, fim: mascaraHora(e.target.value) }))} /></Campo>
        </div>

        <div className="mt-5 rounded-[20px] bg-surface-2 p-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
          <p className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">Assim fica o turno</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-[13px]">
            {exemplos.map((e) => (
              <li key={e.rot} className="flex items-center justify-between gap-3">
                <span className="num text-soft">Chamado {e.rot}</span>
                <span className="pill" style={{ '--st': e.turno === 'comercial' ? 'var(--st-executado)' : e.turno === 'noite' ? 'var(--st-no_local)' : 'var(--st-orcamento)' } as CSSProperties}>{TURNO_LABEL[e.turno]}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          {mudouH && <button type="button" className={btn.fantasma} onClick={() => setH(horario)}>Descartar</button>}
          <button type="button" className={btn.primario} disabled={salvandoH || !mudouH}
            onClick={() => startH(async () => {
              const r = await salvarHorario(h)
              toast(r.ok ? 'Horário comercial salvo. Vale para os próximos chamados.' : r.erro, { tipo: r.ok ? 'ok' : 'erro' })
            })}>
            {salvandoH ? 'Salvando…' : 'Salvar horário'}
          </button>
        </div>
      </section>

      {/* romaneio */}
      <section className="rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
        <h2 className="font-display text-[18px] font-bold tracking-[-0.02em]">Modelo do romaneio</h2>
        <p className="mt-0.5 text-[12.5px] text-soft">A mensagem que vai para o grupo do técnico. Linhas com campo vazio somem sozinhas.</p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-2">
            <textarea ref={area} value={texto} onChange={(e) => setTexto(e.target.value)} rows={9} spellCheck={false}
              aria-label="Modelo do romaneio" className={`${textareaCls} min-h-[220px] font-mono text-[12px] leading-[1.6]`} />
            <div>
              <p className="mb-1.5 text-[11.5px] text-faint">Clique para inserir um campo</p>
              <div className="flex flex-wrap gap-1">
                {CAMPOS.map((c) => (
                  <button key={c} type="button" onClick={() => inserir(c)}
                    className="h-7 rounded-full bg-chip px-2.5 font-mono text-[11px] text-soft transition-colors hover:bg-hover hover:text-fg">{`{${c}}`}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="min-w-0">
            <p className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">Prévia no WhatsApp</p>
            <div className="mt-2 rounded-[20px] bg-[color-mix(in_srgb,var(--bolha)_35%,var(--surface-2))] p-3 shadow-[inset_0_0_0_1px_var(--border)]">
              <Bolha>{previa || <span className="text-faint">Modelo vazio: vai o padrão.</span>}</Bolha>
              <p className="mt-1.5 text-right text-[10.5px] text-faint">09:41 ✓✓</p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {texto.trim() !== ROMANEIO_PADRAO && (
            <button type="button" className={`${btn.fantasma} mr-auto`} onClick={() => setTexto(ROMANEIO_PADRAO)}><RotateCcw size={14} /> Voltar ao padrão</button>
          )}
          <button type="button" className={btn.tinta} disabled={salvandoR || !mudouR}
            onClick={() => startR(async () => {
              const r = await salvarModeloRomaneio(texto.trim() === ROMANEIO_PADRAO.trim() ? '' : texto)
              toast(r.ok ? 'Modelo do romaneio salvo' : r.erro, { tipo: r.ok ? 'ok' : 'erro' })
            })}>
            {salvandoR ? 'Salvando…' : 'Salvar modelo'}
          </button>
        </div>
      </section>
    </div>
  )
}
