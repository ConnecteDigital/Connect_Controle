'use client'

import { useCallback, useMemo, useState, useTransition } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus, Repeat, RotateCcw, X } from 'lucide-react'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { Kpi, Vazio, btn, chipFiltro, inputCls } from '@/components/ui'
import {
  AreaPeek, FolhaLista, GrupoDia, Info, InfoGrade, LinhaTempo, PeekCabecalho, PeekCorpo, PeekSecao, Proximo, linhaLista, selecionarNaUrl,
} from '@/components/peek'
import { Gaveta } from '@/components/Gaveta'
import { useToast } from '@/components/Toast'
import {
  cancelarLancamento, criarLancamento, desfazerPagamento, editarLancamento, marcarLancamentoPago,
} from '@/app/actions/financeiro'
import {
  corCategoria, rotuloPeriodo, type CategoriaFinanceira, type Lancamento, type ResumoFinanceiro, type SemanaFluxo,
} from '@/lib/db/financeiro'
import { BarraFiltros, Pilula, TopoTela, ddmm, dinheiroCurto, dinheiroKpi, rotuloDia, type FiltroTela, type PracaOpcao } from './comum'
import { GraficoFluxo } from './GraficoFluxo'
import { FormLancamento, paraEntrada, rascunhoInicial, type MarcaOpcao, type RascunhoLancamento } from './FormLancamento'

export type FiltroLista = 'tudo' | 'entradas' | 'saidas' | 'pendentes' | 'vencidos'

export interface TelaFinanceiroProps {
  base: string
  filtro: FiltroTela
  hoje: string
  pracas: PracaOpcao[]
  marcas: MarcaOpcao[]
  categorias: CategoriaFinanceira[]
  resumo: ResumoFinanceiro
  fluxo: SemanaFluxo[]
  lancamentos: Lancamento[]
  podeEditar: boolean
  selecionadoInicial?: string | null
  novoInicial?: boolean
}

const POR_PAGINA = 40

const vencido = (l: Lancamento, hoje: string) => l.status === 'pendente' && l.vencimento < hoje

function situacao(l: Lancamento, hoje: string): { rotulo: string; cor: string } {
  if (l.status === 'pago') return { rotulo: l.tipo === 'entrada' ? 'Recebido' : 'Pago', cor: 'var(--st-executado)' }
  if (l.status === 'cancelado') return { rotulo: 'Cancelado', cor: 'var(--foreground-faint)' }
  if (l.vencimento < hoje) return { rotulo: 'Vencido', cor: 'var(--negative)' }
  if (l.vencimento === hoje) return { rotulo: 'Vence hoje', cor: 'var(--warning)' }
  return { rotulo: 'A pagar', cor: 'var(--st-chamado)' }
}

export function TelaFinanceiro(p: TelaFinanceiroProps) {
  const { base, filtro, hoje, pracas, marcas, categorias, resumo, fluxo, lancamentos, podeEditar } = p
  const toast = useToast()
  const [, start] = useTransition()
  const [sel, setSel] = useState<string | null>(p.selecionadoInicial ?? null)
  const [lista, setLista] = useState<FiltroLista>('tudo')
  const [limite, setLimite] = useState(POR_PAGINA)
  const [gaveta, setGaveta] = useState<{ aberta: boolean; editando: Lancamento | null }>({ aberta: !!p.novoInicial, editando: null })
  const [rasc, setRasc] = useState<RascunhoLancamento>(() => rascunhoInicial(hoje, filtro.praca_id))
  const [salvando, setSalvando] = useState(false)

  const catDe = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias])
  const pracaDe = useMemo(() => new Map(pracas.map((x) => [x.id, x.nome])), [pracas])
  const pracaNome = filtro.praca_id ? pracaDe.get(filtro.praca_id) ?? 'Praça' : 'Rede toda'
  const quando = rotuloPeriodo(filtro.inicio, filtro.fim, hoje)

  // ------------------------------------------------------------ números
  const recebido = resumo.recebido_os + resumo.entradas_avulsas + resumo.receita_terceirizado
  const vencidos = lancamentos.filter((l) => vencido(l, hoje))
  const valorVencido = vencidos.filter((l) => l.tipo === 'saida').reduce((s, l) => s + l.valor, 0)
  const saidasPagasQtd = lancamentos.filter((l) => l.tipo === 'saida' && l.status === 'pago' && l.vencimento >= filtro.inicio).length
  // das OS feitas no período, quanto já foi pago (o recebido em si conta pelo dia do pagamento)
  const pctRecebido = resumo.receita_os > 0 ? Math.round(((resumo.receita_os - resumo.a_receber_os) / resumo.receita_os) * 100) : null

  const conta: Record<FiltroLista, number> = {
    tudo: lancamentos.length,
    entradas: lancamentos.filter((l) => l.tipo === 'entrada').length,
    saidas: lancamentos.filter((l) => l.tipo === 'saida').length,
    pendentes: lancamentos.filter((l) => l.status === 'pendente').length,
    vencidos: vencidos.length,
  }
  const filtrados = lancamentos.filter((l) =>
    lista === 'tudo' ? true : lista === 'entradas' ? l.tipo === 'entrada' : lista === 'saidas' ? l.tipo === 'saida'
      : lista === 'pendentes' ? l.status === 'pendente' : vencido(l, hoje))
  const visiveis = filtrados.slice(0, limite)
  const grupos: { dia: string; itens: Lancamento[] }[] = []
  for (const l of visiveis) {
    const g = grupos[grupos.length - 1]
    if (g?.dia === l.vencimento) g.itens.push(l)
    else grupos.push({ dia: l.vencimento, itens: [l] })
  }
  const atual = lancamentos.find((l) => l.id === sel) ?? null

  // ------------------------------------------------------------ ações
  const abrir = useCallback((id: string | null) => { setSel(id); selecionarNaUrl(id) }, [])
  const fechar = useCallback(() => abrir(null), [abrir])

  const novo = () => { setRasc(rascunhoInicial(hoje, filtro.praca_id)); setGaveta({ aberta: true, editando: null }) }
  const editar = (l: Lancamento) => { setRasc(rascunhoInicial(hoje, filtro.praca_id, l)); setGaveta({ aberta: true, editando: l }) }
  const fecharGaveta = useCallback(() => setGaveta((g) => ({ ...g, aberta: false })), [])

  const salvar = () => {
    const r = paraEntrada(rasc)
    if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
    setSalvando(true)
    start(async () => {
      const res = gaveta.editando ? await editarLancamento(gaveta.editando.id, r.e) : await criarLancamento(r.e)
      setSalvando(false)
      if (!res.ok) { toast(res.erro, { tipo: 'erro' }); return }
      setGaveta({ aberta: false, editando: null })
      toast(gaveta.editando ? 'Lançamento atualizado' : `${r.e.tipo === 'entrada' ? 'Entrada' : 'Saída'} de ${formataDinheiro(r.e.valor)} lançada`)
      if (!gaveta.editando) abrir(res.data.id)
    })
  }

  return (
    <>
      <TopoTela
        titulo="Financeiro."
        frase={<>{dinheiroCurto(resumo.saldo)} de saldo {quando}.</>}
        sub={<>{pracaNome} · recebido {dinheiroCurto(recebido)} − saídas pagas {dinheiroCurto(resumo.saidas_pagas)}{vencidos.length ? <> · <span className="text-negative">{vencidos.length} {vencidos.length === 1 ? 'conta vencida' : 'contas vencidas'}</span></> : null}</>}
        acoes={podeEditar && (
          <button type="button" onClick={novo} className={`${btn.primario} ${btn.grande}`}>
            <Plus size={17} strokeWidth={2.4} /> Novo lançamento
          </button>
        )}
      />
      <BarraFiltros base={base} filtro={filtro} pracas={pracas} />

      {/* KPIs */}
      <div className="mb-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 xl:grid-cols-6">
        <Kpi label="Receita (OS)" valor={dinheiroKpi(resumo.receita_os)} detalhe="serviços executados" />
        <Kpi label="Recebido" valor={dinheiroKpi(recebido)} tomDetalhe="positivo"
          detalhe={pctRecebido !== null ? `entrou no período · ${pctRecebido}% das OS dele já pagas` : 'entrou no período'} />
        <Kpi label="A receber" valor={dinheiroKpi(resumo.a_receber_os)} detalhe="OS em aberto" />
        <Kpi label="Saídas pagas" valor={dinheiroKpi(resumo.saidas_pagas)} detalhe={`${saidasPagasQtd} ${saidasPagasQtd === 1 ? 'lançamento' : 'lançamentos'}`} />
        <Kpi label="Saídas pendentes" valor={dinheiroKpi(resumo.saidas_pendentes)} className="col-span-2 sm:col-span-1"
          detalhe={valorVencido > 0 ? <span className="text-negative">{dinheiroCurto(valorVencido)} vencido</span> : 'nada vencido'} />
        <Kpi label="Saldo" valor={dinheiroKpi(resumo.saldo)} destaque detalhe="recebido − saídas pagas"
          className="order-first col-span-2 sm:order-none sm:col-span-1" />
      </div>

      {/* gráfico + categorias */}
      <div className="mb-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <CartaoFluxo fluxo={fluxo} />
        <CartaoCategorias lancamentos={lancamentos.filter((l) => l.vencimento >= filtro.inicio && l.status !== 'cancelado')}
          catDe={catDe} recebidoOs={resumo.recebido_os} terceirizado={resumo.receita_terceirizado} />
      </div>

      {/* lista + painel */}
      <AreaPeek aberto={!!atual} aoFechar={fechar}
        lista={
          <FolhaLista
            titulo="Lançamentos"
            sub={<>{pracaNome} · vencimento {quando}{conta.vencidos ? ' e vencidos antes' : ''}</>}
            filtros={(['tudo', 'entradas', 'saidas', 'pendentes', 'vencidos'] as FiltroLista[]).map((f) => (
              <button key={f} type="button" onClick={() => { setLista(f); setLimite(POR_PAGINA) }} className={chipFiltro(lista === f)}>
                {{ tudo: 'Tudo', entradas: 'Entradas', saidas: 'Saídas', pendentes: 'Pendentes', vencidos: 'Vencidos' }[f]}
                <span className={`num ${lista === f ? 'opacity-60' : 'text-faint'}`}>{conta[f]}</span>
              </button>
            ))}
          >
            {!filtrados.length ? (
              <Vazio titulo={lista === 'vencidos' ? 'Nada vencido' : 'Nenhum lançamento aqui'}>
                {lista === 'vencidos' ? 'Todas as contas estão em dia.' : 'Use “Novo lançamento” para registrar uma despesa ou entrada avulsa.'}
              </Vazio>
            ) : grupos.map((g) => (
              <div key={g.dia}>
                <GrupoDia>{rotuloDia(g.dia, hoje)} · {g.itens.length}</GrupoDia>
                {g.itens.map((l) => (
                  <LinhaLancamento key={l.id} l={l} hoje={hoje} sel={sel === l.id} cat={l.categoria_id ? catDe.get(l.categoria_id) : undefined}
                    praca={l.praca_id ? pracaDe.get(l.praca_id) ?? '—' : 'Rede'} compacto={!!atual} aoClicar={() => abrir(sel === l.id ? null : l.id)} />
                ))}
              </div>
            ))}
            {filtrados.length > limite && (
              <div className="flex justify-center pt-3">
                <button type="button" onClick={() => setLimite((n) => n + 80)} className={`${btn.secundario} ${btn.pequeno}`}>
                  Mostrar mais {Math.min(80, filtrados.length - limite)} <span className="text-faint">de {filtrados.length - limite}</span>
                </button>
              </div>
            )}
          </FolhaLista>
        }
        peek={atual && (
          <PainelLancamento key={atual.id} l={atual} hoje={hoje} cat={atual.categoria_id ? catDe.get(atual.categoria_id) : undefined}
            praca={atual.praca_id ? pracaDe.get(atual.praca_id) ?? '—' : 'Geral da rede'}
            marca={marcas.find((m) => m.id === atual.marca_id)?.nome_curto ?? '—'}
            podeEditar={podeEditar} aoFechar={fechar} aoEditar={() => editar(atual)} />
        )}
      />

      <Gaveta aberta={gaveta.aberta} aoFechar={fecharGaveta} largura="max-w-[560px]"
        titulo={gaveta.editando ? 'Editar lançamento' : 'Novo lançamento'}
        sub={gaveta.editando ? gaveta.editando.descricao : 'Despesa, conta fixa ou entrada fora das OS'}
        rodape={
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={fecharGaveta} className={btn.fantasma}>Cancelar</button>
            <button type="submit" form="form-lancamento" disabled={salvando} className={`${btn.primario} ${btn.grande}`}>
              {salvando ? 'Salvando…' : gaveta.editando ? 'Salvar alterações' : `Lançar ${rasc.tipo === 'entrada' ? 'entrada' : 'saída'}`}
            </button>
          </div>
        }>
        <FormLancamento r={rasc} mudar={(m) => setRasc((x) => ({ ...x, ...m }))} categorias={categorias} pracas={pracas} marcas={marcas}
          idForm="form-lancamento" aoEnviar={salvar} />
      </Gaveta>
    </>
  )
}

/* ------------------------------------------------------------------ linha */

function LinhaLancamento({ l, hoje, sel, cat, praca, compacto, aoClicar }: {
  l: Lancamento; hoje: string; sel: boolean; cat?: CategoriaFinanceira; praca: string; compacto: boolean; aoClicar: () => void
}) {
  const s = situacao(l, hoje)
  const entrada = l.tipo === 'entrada'
  const Icone = entrada ? ArrowDownLeft : ArrowUpRight
  const cancelado = l.status === 'cancelado'
  return (
    <div role="button" tabIndex={0} onClick={aoClicar} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aoClicar() } }}
      className={`${linhaLista(sel)} grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-x-3 ${compacto ? '' : 'md:grid-cols-[36px_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.7fr)_128px_104px]'} ${cancelado ? 'opacity-55' : ''}`}>
      <span className={`grid size-9 place-items-center rounded-xl ${entrada ? 'bg-[color-mix(in_srgb,var(--positive)_12%,transparent)] text-positive' : 'bg-chip text-soft'}`}>
        <Icone size={17} strokeWidth={2.2} />
      </span>
      <span className="min-w-0">
        <span className={`block truncate text-[13.5px] font-semibold ${cancelado ? 'line-through' : ''}`}>
          {l.descricao}
          {l.recorrente && <Repeat size={12} className="ml-1.5 inline -translate-y-px text-faint" aria-label="conta fixa" />}
        </span>
        <span className={`flex min-w-0 items-center gap-1.5 truncate text-[12px] text-soft ${compacto ? '' : 'md:block'}`}>
          <span className={`inline-flex min-w-0 items-center gap-1.5 ${compacto ? '' : 'md:hidden'}`}>
            <span className="size-[7px] shrink-0 rounded-full" style={{ background: corCategoria(cat) }} />
            <span className="truncate">{cat?.nome ?? 'Sem categoria'}</span>
            <span className="text-faint">·</span>
          </span>
          <span className="truncate">{l.fornecedor || (l.tecnico_id ? 'Comissão de técnico' : '—')}</span>
        </span>
      </span>
      {!compacto && (
        <>
          <span className="hidden min-w-0 items-center gap-2 text-[12.5px] md:flex">
            <span className="size-2 shrink-0 rounded-full" style={{ background: corCategoria(cat) }} />
            <span className="truncate">{cat?.nome ?? <span className="text-faint">Sem categoria</span>}</span>
          </span>
          <span className="hidden truncate text-[12.5px] text-soft md:block">{praca}</span>
        </>
      )}
      <span className={`flex flex-col items-end gap-1 ${compacto ? 'sm:flex-row sm:items-center sm:gap-3' : 'md:contents'}`}>
        <span className={`num text-right font-display text-[14.5px] font-semibold tracking-[-0.01em] ${entrada ? 'text-positive' : 'text-fg'} ${cancelado ? 'line-through' : ''}`}>
          {entrada ? '+' : '−'} {formataDinheiro(l.valor)}
        </span>
        <span className={`flex justify-end ${compacto ? 'sm:w-[96px]' : 'md:justify-self-end'}`}>
          <Pilula cor={s.cor} className="!h-[22px] text-[11.5px]">{s.rotulo}</Pilula>
        </span>
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ painel */

function PainelLancamento({ l, hoje, cat, praca, marca, podeEditar, aoFechar, aoEditar }: {
  l: Lancamento; hoje: string; cat?: CategoriaFinanceira; praca: string; marca: string
  podeEditar: boolean; aoFechar: () => void; aoEditar: () => void
}) {
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [pagoEm, setPagoEm] = useState(hoje)
  const [confirmaCancelar, setConfirmaCancelar] = useState(false)
  const s = situacao(l, hoje)
  const entrada = l.tipo === 'entrada'

  const rodar = (fn: () => Promise<{ ok: boolean; erro?: string }>, ok: string) => start(async () => {
    const r = await fn()
    if (!r.ok) toast(r.erro ?? 'Não deu certo.', { tipo: 'erro' })
    else toast(ok)
  })

  const atraso = vencido(l, hoje) ? Math.round((Date.parse(hoje) - Date.parse(l.vencimento)) / 86400000) : 0

  return (
    <>
      <PeekCabecalho titulo={l.descricao} aoFechar={aoFechar}
        sub={<span className="inline-flex flex-wrap items-center gap-x-1.5">{entrada ? 'Entrada' : 'Saída'} · <span className="inline-flex items-center gap-1"><span className="size-[7px] rounded-full" style={{ background: corCategoria(cat) }} />{cat?.nome ?? 'Sem categoria'}</span> · {praca}</span>} />
      <PeekCorpo>
        <div className="px-[22px] pb-4">
          <p className={`num font-display text-[38px] font-bold leading-none tracking-[-0.04em] ${entrada ? 'text-positive' : ''} ${l.status === 'cancelado' ? 'text-faint line-through' : ''}`}>
            {entrada ? '+' : '−'} {formataDinheiro(l.valor)}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12.5px] text-soft">
            <Pilula cor={s.cor}>{s.rotulo}</Pilula>
            {l.status === 'pago' ? <span>{entrada ? 'recebido' : 'pago'} em {ddmm(l.pago_em)}</span>
              : l.status === 'pendente' && l.vencimento !== hoje ? <span>vence {rotuloDia(l.vencimento, hoje).toLowerCase()}</span> : null}
            {atraso > 0 && <span className="text-negative">· {atraso} {atraso === 1 ? 'dia' : 'dias'} de atraso</span>}
          </div>
        </div>

        {podeEditar && l.status !== 'cancelado' && (
          <Proximo titulo={l.status === 'pago' ? 'Pagamento registrado' : entrada ? 'Registrar recebimento' : 'Registrar pagamento'} className="mb-4">
            <AnimatePresence mode="wait" initial={false}>
              {l.status === 'pendente' ? (
                <motion.div key="pendente" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}
                  className="mt-2.5 flex flex-wrap items-end gap-2">
                  <label className="flex min-w-[150px] flex-1 flex-col gap-1 text-[11.5px] text-soft">
                    {entrada ? 'Recebido em' : 'Pago em'}
                    <input type="date" value={pagoEm} max={hoje} onChange={(e) => setPagoEm(e.target.value)} className={`${inputCls} bg-surface`} />
                  </label>
                  <button type="button" disabled={pendente || !pagoEm} className={`${btn.tinta} flex-1`}
                    onClick={() => rodar(() => marcarLancamentoPago(l.id, pagoEm), entrada ? 'Marcado como recebido' : 'Marcado como pago')}>
                    {entrada ? 'Marcar como recebido' : 'Marcar como pago'}
                  </button>
                </motion.div>
              ) : (
                <motion.div key="pago" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}
                  className="mt-2 flex items-center justify-between gap-2">
                  <p className="text-[13.5px]"><b className="font-semibold">{entrada ? 'Recebido' : 'Pago'} em {ddmm(l.pago_em)}</b><span className="text-soft"> · já conta no saldo</span></p>
                  <button type="button" disabled={pendente} className={`${btn.fantasma} ${btn.pequeno}`}
                    onClick={() => rodar(() => desfazerPagamento(l.id), 'Pagamento desfeito')}>
                    <RotateCcw size={13} /> Desfazer
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </Proximo>
        )}

        <InfoGrade>
          <Info rotulo="Vencimento">{rotuloDia(l.vencimento, hoje)}</Info>
          <Info rotulo={entrada ? 'Recebido em' : 'Pago em'}>{l.pago_em ? ddmm(l.pago_em) : <span className="text-faint">em aberto</span>}</Info>
          <Info rotulo={entrada ? 'Quem pagou' : 'Fornecedor'}>{l.fornecedor || <span className="text-faint">—</span>}</Info>
          <Info rotulo="Praça · marca">{praca}{marca !== '—' ? ` · ${marca}` : ''}</Info>
          <Info rotulo="Conta fixa">{l.recorrente ? 'Sim, todo mês' : 'Não'}</Info>
          <Info rotulo="Competência">{ddmm(l.data_competencia)}</Info>
          {l.observacoes && <Info rotulo="Observações" largo><span className="whitespace-pre-wrap font-normal">{l.observacoes}</span></Info>}
        </InfoGrade>

        <PeekSecao titulo="Histórico">
          <LinhaTempo itens={[
            ...(l.status === 'pago' ? [{ id: 'p', cor: 'var(--st-executado)', texto: <>{entrada ? 'Recebido' : 'Pago'} · <span className="num">{ddmm(l.pago_em)}</span></> }] : []),
            ...(l.status === 'cancelado' ? [{ id: 'c', cor: 'var(--negative)', texto: <>Cancelado · <span className="num">{ddmm(l.updated_at.slice(0, 10))}</span></> }] : []),
            ...(l.tecnico_id ? [{ id: 't', cor: 'var(--primary)', texto: 'Gerado pelo pagamento de comissão' }] : []),
            { id: 'n', cor: 'var(--foreground-faint)', texto: <>Lançado · <span className="num">{ddmm(l.created_at.slice(0, 10))}</span></> },
          ]} />
        </PeekSecao>
      </PeekCorpo>

      {podeEditar && l.status !== 'cancelado' && (
        <footer className="flex shrink-0 items-center gap-2 border-t border-line px-[22px] py-3">
          <button type="button" onClick={aoEditar} className={`${btn.secundario} ${btn.pequeno}`}><Pencil size={13} /> Editar</button>
          {confirmaCancelar ? (
            <span className="ml-auto flex items-center gap-1.5">
              <button type="button" onClick={() => setConfirmaCancelar(false)} className={`${btn.fantasma} ${btn.pequeno}`}>Voltar</button>
              <button type="button" disabled={pendente} className={`${btn.perigo} ${btn.pequeno}`}
                onClick={() => rodar(() => cancelarLancamento(l.id), 'Lançamento cancelado')}>Confirmar cancelamento</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmaCancelar(true)} className={`${btn.fantasma} ${btn.pequeno} ml-auto`}><X size={13} /> Cancelar lançamento</button>
          )}
        </footer>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ cartões */

function CartaoFluxo({ fluxo }: { fluxo: SemanaFluxo[] }) {
  const ent = fluxo.reduce((s, x) => s + x.entradas, 0)
  const sai = fluxo.reduce((s, x) => s + x.saidas, 0)
  return (
    <section className="flex min-w-0 flex-col rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
      <header className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">Entradas e saídas</h2>
          <p className="mt-0.5 text-[12.5px] text-faint">por semana · só o que já foi pago</p>
        </div>
        <div className="flex gap-4 text-[12px]">
          <span className="flex items-center gap-1.5 text-soft"><span className="size-2 rounded-full bg-primary" />Entradas <b className="num font-semibold text-fg">{dinheiroCurto(ent)}</b></span>
          <span className="flex items-center gap-1.5 text-soft"><span className="size-2 rounded-full bg-fg opacity-80" />Saídas <b className="num font-semibold text-fg">{dinheiroCurto(sai)}</b></span>
        </div>
      </header>
      <GraficoFluxo dados={fluxo} />
    </section>
  )
}

function CartaoCategorias({ lancamentos, catDe, recebidoOs, terceirizado }: {
  lancamentos: Lancamento[]; catDe: Map<string, CategoriaFinanceira>; recebidoOs: number; terceirizado: number
}) {
  const [tipo, setTipo] = useState<'saida' | 'entrada'>('saida')
  const linhas = useMemo(() => {
    const m = new Map<string, { nome: string; cor: string; valor: number }>()
    if (tipo === 'entrada') {
      if (recebidoOs > 0) m.set('os', { nome: 'Serviços (OS)', cor: 'var(--primary)', valor: recebidoOs })
      if (terceirizado > 0) m.set('terc', { nome: 'Terceirizados', cor: 'var(--st-terceirizado)', valor: terceirizado })
    }
    for (const l of lancamentos) {
      if (l.tipo !== tipo) continue
      if (tipo === 'entrada' && l.status !== 'pago') continue
      const c = l.categoria_id ? catDe.get(l.categoria_id) : undefined
      const k = c?.id ?? 'sem'
      const atual = m.get(k) ?? { nome: c?.nome ?? 'Sem categoria', cor: corCategoria(c), valor: 0 }
      atual.valor += l.valor
      m.set(k, atual)
    }
    const todas = [...m.values()].sort((a, b) => b.valor - a.valor)
    if (todas.length <= 6) return todas
    const resto = todas.slice(5).reduce((s, x) => s + x.valor, 0)
    return [...todas.slice(0, 5), { nome: `Outras (${todas.length - 5})`, cor: 'var(--foreground-faint)', valor: resto }]
  }, [lancamentos, catDe, tipo, recebidoOs, terceirizado])
  const total = linhas.reduce((s, x) => s + x.valor, 0)
  const maior = linhas[0]?.valor ?? 0

  return (
    <section className="min-w-0 rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">Por categoria</h2>
          <p className="num mt-0.5 text-[12.5px] text-faint">{dinheiroCurto(total)} {tipo === 'saida' ? 'em saídas, pagas e a pagar' : 'recebidos'}</p>
        </div>
        <div className="inline-flex shrink-0 rounded-full bg-chip p-[3px]">
          {(['saida', 'entrada'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTipo(t)}
              className={`relative flex h-7 items-center rounded-full px-3 text-[12px] transition-colors ${tipo === t ? 'font-semibold text-fg' : 'text-soft hover:text-fg'}`}>
              {tipo === t && <motion.span layoutId="cat-tipo" className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_2px_rgba(0,0,0,.08)]" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
              <span className="relative">{t === 'saida' ? 'Saídas' : 'Entradas'}</span>
            </button>
          ))}
        </div>
      </header>
      {!linhas.length ? (
        <p className="py-10 text-center text-[13px] text-faint">Nada lançado no período.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {linhas.map((x) => (
            <li key={x.nome} className="min-w-0">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="flex min-w-0 items-center gap-2"><span className="size-2 shrink-0 rounded-full" style={{ background: x.cor }} /><span className="truncate">{x.nome}</span></span>
                <span className="num shrink-0 font-semibold">{dinheiroCurto(x.valor)}<span className="ml-1.5 w-8 font-normal text-faint">{total ? Math.round((x.valor / total) * 100) : 0}%</span></span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-chip">
                <motion.div className="h-full rounded-full" style={{ background: x.cor }}
                  initial={false} animate={{ width: `${maior ? Math.max(2, (x.valor / maior) * 100) : 0}%` }} transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
