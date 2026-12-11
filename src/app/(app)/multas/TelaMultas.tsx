'use client'

import { useCallback, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Ban, Car, Copy, ExternalLink, FileSignature, Pencil, Plus, Send, Trash2 } from 'lucide-react'
import { formataDinheiro, parseDinheiro } from '@/lib/domain/dinheiro'
import { Campo, Iniciais, Kpi, Vazio, btn, chipFiltro, inputCls, textareaCls } from '@/components/ui'
import { AreaPeek, FolhaLista, Info, InfoGrade, LinhaTempo, PeekCabecalho, PeekCorpo, PeekSecao, linhaLista, selecionarNaUrl } from '@/components/peek'
import { Gaveta } from '@/components/Gaveta'
import { useToast } from '@/components/Toast'
import { Chave, Pilula, TopoTela, ddmm, dinheiroCurto, dinheiroKpi } from '@/app/(app)/financeiro/comum'
import { cancelarTermo, excluirMulta, gerarTermo, registrarEnvio, salvarMulta, salvarViatura } from '@/app/actions/multas'
import type { EventoTermo, Multa, MultaEntrada, TermoMulta, Viatura } from '@/lib/db/multas'
import { formataPlaca, linkTermo, normalizaPlaca, placaValida, textoWhatsappTermo, type StatusTermo } from '@/lib/domain/multas'
import { linkWhatsappCliente, linkWhatsappCompartilhar } from '@/lib/domain/telefone'
import { dataHoraAssinatura } from '@/components/os/DocumentoOS'
import { numeroTermo, resumoDispositivo } from '@/components/os/DocumentoTermoMulta'

/* =====================================================================
   Multas da frota. Só a multa em que o técnico NÃO se indicou como
   condutor: lança a multa, junta as do técnico num termo, manda o link
   no WhatsApp, ele assina com o dedo e o desconto sai na comissão.
   ===================================================================== */

export interface TecnicoOpcao { id: string; nome: string; praca_id: string | null; pracas_extra?: string[] | null; telefone: string | null; ativo: boolean }
interface PracaOpcao { id: string; nome: string; uf: string | null }

type Aba = 'sem' | StatusTermo

const ROTULO_ABA: Record<Aba, string> = {
  sem: 'Sem termo', aguardando: 'Aguardando assinatura', assinado: 'Assinados', descontado: 'Descontados', cancelado: 'Cancelados',
}
const COR_STATUS: Record<StatusTermo, string> = {
  aguardando: 'var(--st-agendado)', assinado: 'var(--primary)', descontado: 'var(--st-executado)', cancelado: 'var(--foreground-faint)',
}
const ROTULO_STATUS: Record<StatusTermo, string> = {
  aguardando: 'Aguardando', assinado: 'Assinado · a descontar', descontado: 'Descontado', cancelado: 'Cancelado',
}
const ROTULO_EVENTO: Record<EventoTermo['evento'], string> = {
  criado: 'Termo gerado', enviado: 'Link enviado', aberto: 'Técnico abriu o link', assinado: 'Assinado', descontado: 'Descontado na comissão', cancelado: 'Cancelado',
}
const COR_EVENTO: Record<EventoTermo['evento'], string> = {
  criado: 'var(--foreground-faint)', enviado: 'var(--st-agendado)', aberto: 'var(--st-agendado)', assinado: 'var(--primary)',
  descontado: 'var(--st-executado)', cancelado: 'var(--negative)',
}

const atende = (t: TecnicoOpcao, pracaId: string | null) => !pracaId || !t.praca_id || t.praca_id === pracaId || !!t.pracas_extra?.includes(pracaId)
const dataHora = (m: Pick<Multa, 'data_infracao' | 'hora_infracao'>) => `${ddmm(m.data_infracao)}/${m.data_infracao.slice(2, 4)}${m.hora_infracao ? ` ${m.hora_infracao}` : ''}`

export function TelaMultas(p: {
  hoje: string
  /** https://www.connectecontrole.com.br — base do link do técnico */
  origem: string
  viaturas: Viatura[]
  multas: Multa[]
  termos: TermoMulta[]
  pracas: PracaOpcao[]
  tecnicos: TecnicoOpcao[]
  podeEditar: boolean
  selecionadoInicial: string | null
}) {
  const { hoje, viaturas, multas, termos, pracas, tecnicos, podeEditar } = p
  const router = useRouter()
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [sel, setSel] = useState<string | null>(p.selecionadoInicial)
  const [praca, setPraca] = useState<string | null>(null)
  const [aba, setAba] = useState<Aba>(() => {
    if (p.selecionadoInicial?.startsWith('t:')) return termos.find((t) => `t:${t.id}` === p.selecionadoInicial)?.status ?? 'sem'
    return multas.some((m) => !m.termo_id) || !termos.length ? 'sem' : 'aguardando'
  })
  const [form, setForm] = useState<{ aberto: boolean; multa: Multa | null }>({ aberto: false, multa: null })
  const [frota, setFrota] = useState(false)

  const abrir = useCallback((id: string | null) => { setSel(id); selecionarNaUrl(id) }, [])
  const fechar = useCallback(() => abrir(null), [abrir])

  const nomePraca = useCallback((id: string | null) => pracas.find((x) => x.id === id)?.nome ?? 'Sem base', [pracas])
  const daPraca = <T extends { praca_id: string | null }>(x: T) => !praca || x.praca_id === praca

  const semTermo = multas.filter((m) => !m.termo_id && daPraca(m))
  const termosPraca = termos.filter(daPraca)
  const porStatus = (s: StatusTermo) => termosPraca.filter((t) => t.status === s)
  const soma = (xs: { total?: number; valor_total?: number }[]) => xs.reduce((s, x) => s + (x.total ?? x.valor_total ?? 0), 0)

  const conta: Record<Aba, number> = {
    sem: semTermo.length, aguardando: porStatus('aguardando').length, assinado: porStatus('assinado').length,
    descontado: porStatus('descontado').length, cancelado: porStatus('cancelado').length,
  }

  // multas sem termo agrupadas por técnico
  const porTecnico = new Map<string, Multa[]>()
  for (const m of semTermo) porTecnico.set(m.tecnico_id, [...(porTecnico.get(m.tecnico_id) ?? []), m])
  const grupos = [...porTecnico.entries()].map(([tecnico_id, ms]) => ({ tecnico_id, tecnico: ms[0].tecnico, multas: ms, total: soma(ms) }))
    .sort((a, b) => b.total - a.total)

  const multaSel = sel?.startsWith('m:') ? multas.find((m) => `m:${m.id}` === sel) ?? null : null
  const termoSel = sel?.startsWith('t:') ? termos.find((t) => `t:${t.id}` === sel) ?? null : null

  const gerar = (tecnicoId: string, ids: string[]) => start(async () => {
    const r = await gerarTermo(tecnicoId, ids)
    if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
    toast(`Termo Nº ${numeroTermo(r.data.numero)} gerado · ${formataDinheiro(r.data.total)}. Agora mande o link pro técnico.`)
    setAba('aguardando')
    abrir(`t:${r.data.id}`)
    router.refresh()
  })

  const aguardando = porStatus('aguardando')
  const assinados = porStatus('assinado')

  return (
    <>
      <TopoTela
        titulo="Multas."
        frase={aguardando.length ? <>{dinheiroCurto(soma(aguardando))} aguardando assinatura.</> : semTermo.length ? <>{semTermo.length} {semTermo.length === 1 ? 'multa' : 'multas'} sem termo.</> : <>Tudo em dia.</>}
        sub={<>Só multa em que o técnico não se indicou como condutor · reembolso à vista, descontado na comissão</>}
        acoes={podeEditar && (
          <>
            <button type="button" onClick={() => setFrota(true)} className={btn.secundario}><Car size={16} /> Viaturas <span className="num text-faint">{viaturas.filter((v) => v.ativo).length}</span></button>
            <button type="button" onClick={() => setForm({ aberto: true, multa: null })} className={btn.primario}><Plus size={16} strokeWidth={2.6} /> Nova multa</button>
          </>
        )}
      />

      <div className="no-scrollbar -mx-3 mb-4 flex gap-1.5 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        {[{ id: null as string | null, nome: 'Rede' }, ...pracas].map((x) => (
          <button key={x.id ?? 'rede'} type="button" onClick={() => setPraca(x.id)}
            className={praca === x.id ? chipFiltro(true) : 'inline-flex h-8 shrink-0 items-center rounded-full bg-surface px-3.5 text-[12.5px] text-soft shadow-sombra transition-colors hover:text-fg'}>
            {x.nome}
          </button>
        ))}
      </div>

      <div className="mb-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <Kpi label="Sem termo" valor={dinheiroKpi(soma(semTermo))} detalhe={`${semTermo.length} ${semTermo.length === 1 ? 'multa' : 'multas'}`} />
        <Kpi label="Aguardando assinatura" valor={dinheiroKpi(soma(aguardando))} detalhe={`${aguardando.length} ${aguardando.length === 1 ? 'termo' : 'termos'}`} />
        <Kpi label="Assinados a descontar" valor={dinheiroKpi(soma(assinados))} destaque detalhe={`${assinados.length} ${assinados.length === 1 ? 'termo' : 'termos'} · sai na comissão`} />
        <Kpi label="Já descontado" valor={dinheiroKpi(soma(porStatus('descontado')))} tomDetalhe="positivo" detalhe={`${conta.descontado} ${conta.descontado === 1 ? 'termo' : 'termos'}`} />
      </div>

      <AreaPeek aberto={!!(multaSel || termoSel)} aoFechar={fechar}
        lista={
          <FolhaLista titulo={ROTULO_ABA[aba]} sub={<>{praca ? nomePraca(praca) : 'Rede toda'}</>}
            filtros={(['sem', 'aguardando', 'assinado', 'descontado', 'cancelado'] as Aba[]).map((a) => (
              <button key={a} type="button" onClick={() => setAba(a)} className={chipFiltro(aba === a)}>
                {ROTULO_ABA[a]}
                <span className={`num ${aba === a ? 'opacity-60' : 'text-faint'}`}>{conta[a]}</span>
              </button>
            ))}>
            {aba === 'sem' ? (
              !grupos.length ? (
                <Vazio titulo="Nenhuma multa sem termo" acao={podeEditar && <button type="button" onClick={() => setForm({ aberto: true, multa: null })} className={btn.secundario}><Plus size={16} /> Lançar multa</button>}>
                  Lance aqui só a multa em que o técnico escolheu não se indicar como condutor.
                </Vazio>
              ) : grupos.map((g) => (
                <div key={g.tecnico_id} className="mb-1.5 rounded-[20px] bg-surface-2 p-1.5 shadow-[inset_0_0_0_1px_var(--border)]">
                  <div className="flex items-center gap-3 px-2 py-1.5">
                    <Iniciais nome={g.tecnico} cor="var(--primary-ink)" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold">{g.tecnico}</span>
                      <span className="block truncate text-[12px] text-soft">{g.multas.length} {g.multas.length === 1 ? 'multa' : 'multas'} · <span className="num font-medium text-fg">{formataDinheiro(g.total)}</span></span>
                    </span>
                    {podeEditar && (
                      <button type="button" disabled={pendente} onClick={() => gerar(g.tecnico_id, g.multas.map((m) => m.id))} className={`${btn.tinta} ${btn.pequeno}`}>
                        <FileSignature size={14} /> Gerar termo
                      </button>
                    )}
                  </div>
                  {g.multas.map((m) => <LinhaMulta key={m.id} m={m} sel={sel === `m:${m.id}`} aoClicar={() => abrir(sel === `m:${m.id}` ? null : `m:${m.id}`)} />)}
                </div>
              ))
            ) : (
              !porStatus(aba).length ? (
                <Vazio titulo={`Nenhum termo ${ROTULO_STATUS[aba].toLowerCase()}`}>
                  {aba === 'aguardando' ? 'Gere o termo na aba "Sem termo" e mande o link pro técnico.' : 'Nada por aqui.'}
                </Vazio>
              ) : porStatus(aba).map((t) => (
                <LinhaTermo key={t.id} t={t} placas={[...new Set(multas.filter((m) => m.termo_id === t.id).map((m) => formataPlaca(m.placa)))]}
                  sel={sel === `t:${t.id}`} aoClicar={() => abrir(sel === `t:${t.id}` ? null : `t:${t.id}`)} />
              ))
            )}
          </FolhaLista>
        }
        peek={
          multaSel ? (
            <PainelMulta key={multaSel.id} m={multaSel} nomePraca={nomePraca} termo={termos.find((t) => t.id === multaSel.termo_id) ?? null} podeEditar={podeEditar}
              aoFechar={fechar} aoEditar={() => setForm({ aberto: true, multa: multaSel })} aoAbrirTermo={(id) => { const t = termos.find((x) => x.id === id); if (t) setAba(t.status); abrir(`t:${id}`) }} />
          ) : termoSel ? (
            <PainelTermo key={termoSel.id + termoSel.status} t={termoSel} origem={p.origem} multas={multas.filter((m) => m.termo_id === termoSel.id)} nomePraca={nomePraca}
              podeEditar={podeEditar} aoFechar={fechar} />
          ) : null
        }
      />

      {podeEditar && (
        <>
          <FormMulta aberta={form.aberto} multa={form.multa} hoje={hoje} pracas={pracas} tecnicos={tecnicos} viaturas={viaturas}
            pracaInicial={praca} aoFechar={() => setForm({ aberto: false, multa: null })}
            aoSalvar={(id) => { setAba('sem'); abrir(`m:${id}`) }} />
          <GavetaViaturas aberta={frota} aoFechar={() => setFrota(false)} viaturas={viaturas} pracas={pracas} tecnicos={tecnicos} />
        </>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ linhas */

function LinhaMulta({ m, sel, aoClicar }: { m: Multa; sel: boolean; aoClicar: () => void }) {
  return (
    <div role="button" tabIndex={0} onClick={aoClicar} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aoClicar() } }}
      className={`${linhaLista(sel)} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 !py-2`}>
      <span className="min-w-0 pl-1">
        <span className="block truncate text-[13px] font-medium">{m.infracao}</span>
        <span className="block truncate text-[11.5px] text-soft">
          <span className="num">{dataHora(m)}</span> · <span className="num">{formataPlaca(m.placa)}</span>{m.local ? ` · ${m.local}` : ''}
        </span>
      </span>
      <span className="text-right">
        <span className="num block text-[13px] font-semibold">{formataDinheiro(m.valor_total)}</span>
        {m.valor_nao_indicacao > 0 && <span className="num block text-[11px] text-faint">multa {formataDinheiro(m.valor_multa)} + não indicação</span>}
      </span>
    </div>
  )
}

function LinhaTermo({ t, placas, sel, aoClicar }: { t: TermoMulta; placas: string[]; sel: boolean; aoClicar: () => void }) {
  const abriu = t.eventos.some((e) => e.evento === 'aberto')
  return (
    <div role="button" tabIndex={0} onClick={aoClicar} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aoClicar() } }}
      className={`${linhaLista(sel)} grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-x-3`}>
      <Iniciais nome={t.tecnico} cor={COR_STATUS[t.status]} />
      <span className="min-w-0">
        <span className="block truncate text-[13.5px] font-semibold">{t.tecnico}</span>
        <span className="block truncate text-[12px] text-soft">
          Nº <span className="num">{numeroTermo(t.numero)}</span> · {ddmm(t.created_at.slice(0, 10))}{placas.length ? ` · ${placas.join(', ')}` : ''}
          {t.status === 'aguardando' && <> · {abriu ? 'abriu o link' : t.eventos.some((e) => e.evento === 'enviado') ? 'link enviado' : 'link não enviado'}</>}
        </span>
      </span>
      <span className="flex flex-col items-end gap-0.5">
        <span className="num font-display text-[15px] font-bold tracking-[-0.01em]">{formataDinheiro(t.total)}</span>
        <Pilula cor={COR_STATUS[t.status]}>{ROTULO_STATUS[t.status]}</Pilula>
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ painel da multa */

function PainelMulta({ m, termo, nomePraca, podeEditar, aoFechar, aoEditar, aoAbrirTermo }: {
  m: Multa; termo: TermoMulta | null; nomePraca: (id: string | null) => string; podeEditar: boolean
  aoFechar: () => void; aoEditar: () => void; aoAbrirTermo: (id: string) => void
}) {
  const toast = useToast()
  const router = useRouter()
  const [pendente, start] = useTransition()
  const excluir = () => {
    if (!window.confirm('Excluir esta multa?')) return
    start(async () => {
      const r = await excluirMulta(m.id)
      if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
      toast('Multa excluída.')
      aoFechar()
      router.refresh()
    })
  }
  return (
    <>
      <PeekCabecalho titulo={formataDinheiro(m.valor_total)} aoFechar={aoFechar}
        sub={<>{m.tecnico} · <span className="num">{formataPlaca(m.placa)}</span> · <span className="num">{dataHora(m)}</span></>}
        acoes={podeEditar && !m.termo_id && (
          <button type="button" onClick={aoEditar} className={btn.icone} aria-label="Editar multa" title="Editar"><Pencil size={15} /></button>
        )} />
      <PeekCorpo>
        <InfoGrade>
          <Info rotulo="Infração" largo>{m.infracao}</Info>
          <Info rotulo="Local" largo>{m.local || <span className="text-faint">não informado</span>}</Info>
          <Info rotulo="Base">{nomePraca(m.praca_id)}</Info>
          <Info rotulo="Nº do auto">{m.auto_infracao || <span className="text-faint">—</span>}</Info>
          <Info rotulo="Multa (1ª via)"><span className="num">{formataDinheiro(m.valor_multa)}</span></Info>
          <Info rotulo="Não indicação (2ª via)"><span className="num">{m.valor_nao_indicacao > 0 ? formataDinheiro(m.valor_nao_indicacao) : '—'}</span></Info>
          {m.outras_taxas > 0 && <Info rotulo="Taxas da locadora"><span className="num">{formataDinheiro(m.outras_taxas)}</span></Info>}
          <Info rotulo="Total a descontar"><span className="num font-semibold">{formataDinheiro(m.valor_total)}</span></Info>
          {m.observacoes && <Info rotulo="Observações" largo><span className="whitespace-pre-wrap font-normal">{m.observacoes}</span></Info>}
        </InfoGrade>
        <PeekSecao titulo="Termo">
          <div className="px-[22px] pb-4">
            {termo ? (
              <button type="button" onClick={() => aoAbrirTermo(termo.id)} className="text-[13px] font-medium underline-offset-2 hover:underline">
                Nº {numeroTermo(termo.numero)} · {ROTULO_STATUS[termo.status]}
              </button>
            ) : (
              <p className="text-[13px] text-soft">Ainda sem termo. Na lista, use <b className="font-semibold text-fg">Gerar termo</b> no grupo do técnico.</p>
            )}
          </div>
        </PeekSecao>
      </PeekCorpo>
      {podeEditar && !m.termo_id && (
        <footer className="flex shrink-0 gap-2 border-t border-line bg-surface px-[22px] py-3.5">
          <button type="button" onClick={excluir} disabled={pendente} className={btn.perigo}><Trash2 size={15} /> Excluir</button>
          <button type="button" onClick={aoEditar} className={`${btn.secundario} flex-1`}><Pencil size={15} /> Editar</button>
        </footer>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ painel do termo */

function PainelTermo({ t, origem, multas, nomePraca, podeEditar, aoFechar }: {
  t: TermoMulta; origem: string; multas: Multa[]; nomePraca: (id: string | null) => string; podeEditar: boolean; aoFechar: () => void
}) {
  const toast = useToast()
  const router = useRouter()
  const [pendente, start] = useTransition()
  const [cancelando, setCancelando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const link = linkTermo(t.token, origem)
  const msg = textoWhatsappTermo(t.tecnico, t.numero, formataDinheiro(t.total), link)
  const wa = (t.tecnico_telefone && linkWhatsappCliente(t.tecnico_telefone, msg)) || linkWhatsappCompartilhar(msg)
  const ativo = t.status === 'aguardando'

  const enviado = () => { if (podeEditar) void registrarEnvio(t.id).then(() => router.refresh()) }
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast('Link copiado.')
      enviado()
    } catch { toast('Não deu pra copiar. Segure no link e copie.', { tipo: 'erro' }) }
  }
  const cancelar = () => start(async () => {
    const r = await cancelarTermo(t.id, motivo.trim() || null)
    if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
    toast('Termo cancelado. As multas voltaram para "Sem termo".')
    aoFechar()
    router.refresh()
  })

  return (
    <>
      <PeekCabecalho titulo={`Termo Nº ${numeroTermo(t.numero)}`} aoFechar={aoFechar}
        sub={<>{t.tecnico} · {nomePraca(t.praca_id)}</>} />
      <PeekCorpo className="!pb-0">
        <div className="flex items-end justify-between gap-3 px-[22px] pb-1">
          <div>
            <p className="text-[12px] text-soft">{t.status === 'descontado' ? 'Descontado' : 'A descontar'}</p>
            <p className="num font-display text-[38px] font-bold leading-none tracking-[-0.04em]">{formataDinheiro(t.total)}</p>
          </div>
          <Pilula cor={COR_STATUS[t.status]}>{ROTULO_STATUS[t.status]}</Pilula>
        </div>
        <InfoGrade>
          <Info rotulo="Gerado em">{dataHoraAssinatura(t.created_at)}</Info>
          <Info rotulo="Assinado em">{t.assinado_em ? dataHoraAssinatura(t.assinado_em) : <span className="text-faint">ainda não</span>}</Info>
          {t.descontado_em && <Info rotulo="Descontado na comissão de"><span className="num">{ddmm(t.descontado_em)}/{t.descontado_em.slice(0, 4)}</span></Info>}
          {t.cancelado_em && <Info rotulo="Motivo do cancelamento" largo>{t.motivo_cancelamento || <span className="text-faint">não informado</span>}</Info>}
        </InfoGrade>

        {t.status !== 'cancelado' && (
          <PeekSecao titulo={`Multas · ${multas.length}`}>
            <div className="flex flex-col px-2.5 pb-3">
              {multas.map((m) => (
                <div key={m.id} className="flex items-center gap-3 rounded-2xl px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{m.infracao}</span>
                    <span className="block truncate text-[11.5px] text-soft"><span className="num">{dataHora(m)}</span> · <span className="num">{formataPlaca(m.placa)}</span></span>
                  </span>
                  <span className="num text-[13px] font-semibold">{formataDinheiro(m.valor_total)}</span>
                </div>
              ))}
            </div>
          </PeekSecao>
        )}

        {t.status !== 'cancelado' && (
          <PeekSecao titulo={ativo ? 'Mandar pro técnico' : 'Documento'}>
            <div className="flex flex-col gap-2 px-[22px] pb-4">
              {ativo && podeEditar && (
                <a href={wa} target="_blank" rel="noopener noreferrer" onClick={enviado} className={`${btn.primario} w-full`}>
                  <Send size={15} /> Mandar no WhatsApp{t.tecnico_telefone ? '' : ' (escolher conversa)'}
                </a>
              )}
              <div className="flex gap-2">
                {ativo && podeEditar && <button type="button" onClick={copiar} className={`${btn.secundario} flex-1`}><Copy size={15} /> Copiar link</button>}
                <a href={link} target="_blank" rel="noopener noreferrer" className={`${btn.secundario} flex-1`}><ExternalLink size={15} /> {ativo ? 'Ver termo' : 'Ver / baixar PDF'}</a>
              </div>
              {ativo && !t.tecnico_telefone && <p className="text-[11.5px] text-faint">Técnico sem telefone no cadastro: o WhatsApp abre pra você escolher a conversa.</p>}
            </div>
          </PeekSecao>
        )}

        <PeekSecao titulo="Trilha de auditoria">
          <div className="pb-5">
            <LinhaTempo itens={t.eventos.map((e, k) => ({
              id: k, cor: COR_EVENTO[e.evento],
              texto: (
                <>
                  <b className="font-semibold text-fg">{ROTULO_EVENTO[e.evento]}</b> · <span className="num">{dataHoraAssinatura(e.quando)}</span>
                  {e.autor && e.evento !== 'aberto' && <> · {e.evento === 'assinado' ? e.autor : e.autor.split(' ')[0]}</>}
                  {(e.ip || e.dispositivo) && <span className="block text-faint">{[e.ip && `IP ${e.ip}`, resumoDispositivo(e.dispositivo)].filter(Boolean).join(' · ')}</span>}
                  {e.detalhe && <span className="block text-faint">{e.detalhe}</span>}
                </>
              ),
            }))} />
            {t.documento_hash && <p className="mt-2 break-all px-[22px] text-[11px] text-faint">Código do documento: {t.documento_hash}</p>}
          </div>
        </PeekSecao>
      </PeekCorpo>

      {podeEditar && (t.status === 'aguardando' || t.status === 'assinado') && (
        <footer className="shrink-0 border-t border-line bg-surface px-[22px] py-3.5">
          {cancelando ? (
            <div className="flex flex-col gap-2">
              <textarea className={textareaCls} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300}
                placeholder={t.status === 'assinado' ? 'Motivo do cancelamento (obrigatório)' : 'Motivo (opcional): ex. valor errado'} />
              <div className="flex gap-2">
                <button type="button" onClick={() => setCancelando(false)} className={`${btn.secundario} flex-1`}>Voltar</button>
                <button type="button" onClick={cancelar} disabled={pendente || (t.status === 'assinado' && !motivo.trim())} className={`${btn.perigo} flex-1`}>
                  <Ban size={15} /> Cancelar termo
                </button>
              </div>
              <p className="text-[11.5px] text-faint">As multas voltam pra &quot;Sem termo&quot;. Dá pra corrigir e gerar outro.</p>
            </div>
          ) : (
            <button type="button" onClick={() => setCancelando(true)} className={`${btn.fantasma} w-full`}><Ban size={15} /> Cancelar termo</button>
          )}
        </footer>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ formulário da multa */

const INFRACOES = [
  'Avançar o sinal vermelho', 'Excesso de velocidade até 20%', 'Excesso de velocidade de 20% a 50%', 'Excesso de velocidade acima de 50%',
  'Estacionar em local proibido', 'Parar sobre a faixa de pedestres', 'Usar o celular ao volante', 'Dirigir sem cinto de segurança',
  'Rodízio / restrição de circulação', 'Transitar em faixa exclusiva de ônibus', 'Conversão proibida', 'Evadir-se do pedágio',
]

const dinheiroTexto = (v: number) => (v ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '')

function FormMulta({ aberta, multa, hoje, pracas, tecnicos, viaturas, pracaInicial, aoFechar, aoSalvar }: {
  aberta: boolean; multa: Multa | null; hoje: string; pracas: PracaOpcao[]; tecnicos: TecnicoOpcao[]; viaturas: Viatura[]
  pracaInicial: string | null; aoFechar: () => void; aoSalvar: (id: string) => void
}) {
  // remonta a cada abertura: o estado começa do zero (ou da multa editada)
  if (!aberta) return null
  return <FormMultaAberto key={multa?.id ?? 'nova'} {...{ multa, hoje, pracas, tecnicos, viaturas, pracaInicial, aoFechar, aoSalvar }} />
}

function FormMultaAberto({ multa, hoje, pracas, tecnicos, viaturas, pracaInicial, aoFechar, aoSalvar }: {
  multa: Multa | null; hoje: string; pracas: PracaOpcao[]; tecnicos: TecnicoOpcao[]; viaturas: Viatura[]
  pracaInicial: string | null; aoFechar: () => void; aoSalvar: (id: string) => void
}) {
  const toast = useToast()
  const router = useRouter()
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [d, setD] = useState({
    praca_id: multa?.praca_id ?? pracaInicial ?? '',
    placa: multa ? formataPlaca(multa.placa) : '',
    viatura_id: multa?.viatura_id ?? null as string | null,
    tecnico_id: multa?.tecnico_id ?? '',
    data: multa?.data_infracao ?? '',
    hora: multa?.hora_infracao ?? '',
    local: multa?.local ?? '',
    infracao: multa?.infracao ?? '',
    auto: multa?.auto_infracao ?? '',
    valor: multa ? dinheiroTexto(multa.valor_multa) : '',
    nic: multa ? dinheiroTexto(multa.valor_nao_indicacao) : '',
    taxas: multa ? dinheiroTexto(multa.outras_taxas) : '',
    obs: multa?.observacoes ?? '',
  })
  const muda = (x: Partial<typeof d>) => setD((v) => ({ ...v, ...x }))

  const vMulta = parseDinheiro(d.valor) ?? 0
  const vNic = parseDinheiro(d.nic) ?? 0
  const vTaxas = parseDinheiro(d.taxas) ?? 0
  const total = vMulta + vNic + vTaxas

  const viaturasAtivas = viaturas.filter((v) => v.ativo)
  const daBase = tecnicos.filter((t) => t.ativo && d.praca_id && atende(t, d.praca_id))
  const outros = tecnicos.filter((t) => t.ativo && !daBase.includes(t))
  const tecnicoAtual = tecnicos.find((t) => t.id === d.tecnico_id)

  // placa digitada bate com uma viatura: completa base e sugere o motorista de costume
  const mudaPlaca = (texto: string) => {
    const placa = texto.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 8)
    const v = viaturas.find((x) => x.placa === normalizaPlaca(placa))
    muda({
      placa,
      viatura_id: v?.id ?? null,
      ...(v?.praca_id && !d.praca_id ? { praca_id: v.praca_id } : {}),
      ...(v?.tecnico_id && !d.tecnico_id ? { tecnico_id: v.tecnico_id } : {}),
    })
  }

  const salvar = () => {
    const entrada: MultaEntrada = {
      praca_id: d.praca_id || null, viatura_id: d.viatura_id, placa: d.placa, tecnico_id: d.tecnico_id,
      data_infracao: d.data, hora_infracao: d.hora || null, local: d.local, infracao: d.infracao, auto_infracao: d.auto,
      valor_multa: vMulta, valor_nao_indicacao: vNic, outras_taxas: vTaxas, observacoes: d.obs,
    }
    if (!placaValida(d.placa)) { setErro('Informe a placa do carro (ex.: ABC-1D23).'); return }
    if (!d.tecnico_id) { setErro('Escolha o técnico que estava com o carro.'); return }
    setErro(null)
    start(async () => {
      const r = await salvarMulta(multa?.id ?? null, entrada)
      if (!r.ok) { setErro(r.erro); return }
      toast(multa ? 'Multa atualizada.' : `Multa lançada para ${tecnicoAtual?.nome.split(' ')[0] ?? 'o técnico'}.`)
      aoFechar()
      aoSalvar(r.data)
      router.refresh()
    })
  }

  const vezes = (k: number) => muda({ nic: dinheiroTexto(Math.round(vMulta * k * 100) / 100) })

  return (
    <Gaveta aberta aoFechar={aoFechar} fecharFora={false} largura="max-w-[620px]"
      titulo={multa ? 'Editar multa' : 'Nova multa'}
      sub="Só quando o técnico não se indicou como condutor"
      rodape={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12.5px] text-soft">Total a descontar <b className="num ml-1 font-display text-[18px] font-bold text-fg">{formataDinheiro(total)}</b></span>
          <button type="submit" form="form-multa" disabled={pendente} className={btn.primario}>{pendente ? 'Salvando…' : multa ? 'Salvar' : 'Lançar multa'}</button>
        </div>
      }>
      <form id="form-multa" className="grid grid-cols-2 gap-4 px-6 py-5" onSubmit={(e) => { e.preventDefault(); salvar() }}>
        <Campo label="Placa" dica={d.viatura_id ? 'Viatura cadastrada.' : d.placa.length >= 7 ? 'Placa fora do cadastro de viaturas (pode lançar assim mesmo).' : undefined}>
          <input className={`${inputCls} num uppercase`} value={d.placa} onChange={(e) => mudaPlaca(e.target.value)} placeholder="ABC-1D23" list="placas-viaturas" autoFocus={!multa} />
          <datalist id="placas-viaturas">
            {viaturasAtivas.map((v) => <option key={v.id} value={formataPlaca(v.placa)}>{[v.modelo, pracas.find((x) => x.id === v.praca_id)?.nome].filter(Boolean).join(' · ')}</option>)}
          </datalist>
        </Campo>
        <Campo label="Base">
          <select className={inputCls} value={d.praca_id} onChange={(e) => muda({ praca_id: e.target.value })}>
            <option value="">Escolha…</option>
            {pracas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </Campo>
        <Campo label="Técnico que estava com o carro" className="col-span-2" dica="O carro pode ter trocado de mão (manutenção): confira quem estava dirigindo no dia.">
          <select className={inputCls} value={d.tecnico_id} onChange={(e) => muda({ tecnico_id: e.target.value })}>
            <option value="">Escolha o técnico…</option>
            {daBase.length > 0 && <optgroup label="Desta base">{daBase.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</optgroup>}
            <optgroup label={daBase.length ? 'Outras bases' : 'Técnicos'}>{outros.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</optgroup>
            {tecnicoAtual && !tecnicoAtual.ativo && <option value={tecnicoAtual.id}>{tecnicoAtual.nome} (inativo)</option>}
          </select>
        </Campo>
        <Campo label="Data da infração">
          <input type="date" className={`${inputCls} num`} value={d.data} max={hoje} onChange={(e) => muda({ data: e.target.value })} />
        </Campo>
        <Campo label="Hora (opcional)">
          <input type="time" className={`${inputCls} num`} value={d.hora} onChange={(e) => muda({ hora: e.target.value })} />
        </Campo>
        <Campo label="Infração" className="col-span-2">
          <input className={inputCls} value={d.infracao} onChange={(e) => muda({ infracao: e.target.value })} list="infracoes" placeholder="Ex.: Avançar o sinal vermelho" maxLength={200} />
          <datalist id="infracoes">{INFRACOES.map((i) => <option key={i} value={i} />)}</datalist>
        </Campo>
        <Campo label="Local (opcional)">
          <input className={inputCls} value={d.local} onChange={(e) => muda({ local: e.target.value })} placeholder="Ex.: Av. Brasil, 5000" maxLength={200} />
        </Campo>
        <Campo label="Nº do auto (opcional)">
          <input className={`${inputCls} num`} value={d.auto} onChange={(e) => muda({ auto: e.target.value })} placeholder="Ex.: E123456789" maxLength={40} />
        </Campo>

        <div className="col-span-2 rounded-[20px] bg-surface-2 p-4 shadow-[inset_0_0_0_1px_var(--border)]">
          <p className="text-[12.5px] font-semibold">Valores que a locadora cobrou</p>
          <p className="mt-0.5 text-[11.5px] text-faint">Lance o que veio na cobrança. Se ela dobrou ou triplicou, a diferença vai em &quot;não indicação&quot;.</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Campo label="Multa da infração (1ª via)">
              <input className={`${inputCls} num`} inputMode="decimal" value={d.valor} onChange={(e) => muda({ valor: e.target.value })} placeholder="0,00" />
            </Campo>
            <Campo label="Multa por não indicação (2ª via)">
              <input className={`${inputCls} num`} inputMode="decimal" value={d.nic} onChange={(e) => muda({ nic: e.target.value })} placeholder="0,00" />
            </Campo>
          </div>
          {vMulta > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-soft">
              Não indicação =
              {[1, 2].map((k) => (
                <button key={k} type="button" onClick={() => vezes(k)} className={chipFiltro(Math.abs(vNic - vMulta * k) < 0.005)}>
                  {k}× a multa <span className="num opacity-70">({k === 1 ? 'duplicada' : 'triplicada'})</span>
                </button>
              ))}
            </div>
          )}
          <Campo label="Taxas da locadora (opcional)" className="mt-3">
            <input className={`${inputCls} num`} inputMode="decimal" value={d.taxas} onChange={(e) => muda({ taxas: e.target.value })} placeholder="0,00" />
          </Campo>
        </div>

        <Campo label="Observações (opcional)" className="col-span-2">
          <textarea className={textareaCls} value={d.obs} onChange={(e) => muda({ obs: e.target.value })} maxLength={500} />
        </Campo>
        {erro && <p role="alert" className="col-span-2 text-[13px] font-medium text-negative">{erro}</p>}
      </form>
    </Gaveta>
  )
}

/* ------------------------------------------------------------------ viaturas */

function GavetaViaturas({ aberta, aoFechar, viaturas, pracas, tecnicos }: {
  aberta: boolean; aoFechar: () => void; viaturas: Viatura[]; pracas: PracaOpcao[]; tecnicos: TecnicoOpcao[]
}) {
  const toast = useToast()
  const router = useRouter()
  const [pendente, start] = useTransition()
  const vazio = { id: null as string | null, placa: '', modelo: '', praca_id: '', tecnico_id: '', ativo: true }
  const [d, setD] = useState(vazio)
  const [erro, setErro] = useState<string | null>(null)
  const muda = (x: Partial<typeof d>) => setD((v) => ({ ...v, ...x }))
  const nomeTec = (id: string | null) => tecnicos.find((t) => t.id === id)?.nome ?? null

  const salvar = () => {
    if (!placaValida(d.placa)) { setErro('Placa inválida (ex.: ABC-1D23).'); return }
    setErro(null)
    start(async () => {
      const r = await salvarViatura(d.id, { placa: d.placa, modelo: d.modelo, praca_id: d.praca_id || null, tecnico_id: d.tecnico_id || null, ativo: d.ativo, observacoes: null })
      if (!r.ok) { setErro(r.erro); return }
      toast(d.id ? 'Viatura atualizada.' : 'Viatura cadastrada.')
      setD(vazio)
      router.refresh()
    })
  }

  const porBase = pracas.map((x) => ({ ...x, vs: viaturas.filter((v) => v.praca_id === x.id) })).filter((x) => x.vs.length)
  const semBase = viaturas.filter((v) => !v.praca_id)
  const tecDaBase = tecnicos.filter((t) => t.ativo && (!d.praca_id || atende(t, d.praca_id)))

  return (
    <Gaveta aberta={aberta} aoFechar={aoFechar} titulo="Viaturas" sub="Carros locados de cada base e quem costuma dirigir" largura="max-w-[620px]">
      <form className="grid grid-cols-2 gap-3 border-b border-line px-6 py-5" onSubmit={(e) => { e.preventDefault(); salvar() }}>
        <p className="col-span-2 text-[13px] font-semibold">{d.id ? `Editar ${formataPlaca(normalizaPlaca(d.placa))}` : 'Cadastrar viatura'}</p>
        <Campo label="Placa">
          <input className={`${inputCls} num uppercase`} value={d.placa} onChange={(e) => muda({ placa: e.target.value.toUpperCase().slice(0, 8) })} placeholder="ABC-1D23" />
        </Campo>
        <Campo label="Modelo (opcional)">
          <input className={inputCls} value={d.modelo} onChange={(e) => muda({ modelo: e.target.value })} placeholder="Ex.: Fiat Strada" maxLength={60} />
        </Campo>
        <Campo label="Base">
          <select className={inputCls} value={d.praca_id} onChange={(e) => muda({ praca_id: e.target.value })}>
            <option value="">Sem base</option>
            {pracas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </Campo>
        <Campo label="Motorista de costume">
          <select className={inputCls} value={d.tecnico_id} onChange={(e) => muda({ tecnico_id: e.target.value })}>
            <option value="">Ninguém fixo</option>
            {tecDaBase.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select>
        </Campo>
        {d.id && <div className="col-span-2"><Chave ligado={d.ativo} aoMudar={(v) => muda({ ativo: v })} dica="Desligue quando o carro for devolvido à locadora.">Viatura em uso</Chave></div>}
        {erro && <p role="alert" className="col-span-2 text-[13px] font-medium text-negative">{erro}</p>}
        <div className="col-span-2 flex gap-2">
          {d.id && <button type="button" onClick={() => { setD(vazio); setErro(null) }} className={btn.secundario}>Cancelar</button>}
          <button type="submit" disabled={pendente} className={`${btn.primario} flex-1`}>{pendente ? 'Salvando…' : d.id ? 'Salvar' : 'Cadastrar'}</button>
        </div>
      </form>

      <div className="px-4 py-4">
        {!viaturas.length ? (
          <Vazio titulo="Nenhuma viatura cadastrada">Cadastre as placas de cada base. Na multa, a placa já sugere a base e o motorista.</Vazio>
        ) : [...porBase, ...(semBase.length ? [{ id: 'sem', nome: 'Sem base', uf: null, vs: semBase }] : [])].map((g) => (
          <div key={g.id} className="mb-3">
            <p className="px-2 pb-1 font-display text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">{g.nome} · {g.vs.length}</p>
            {g.vs.map((v) => (
              <button key={v.id} type="button" onClick={() => setD({ id: v.id, placa: formataPlaca(v.placa), modelo: v.modelo ?? '', praca_id: v.praca_id ?? '', tecnico_id: v.tecnico_id ?? '', ativo: v.ativo })}
                className={`${linhaLista(d.id === v.id)} flex items-center gap-3 ${v.ativo ? '' : 'opacity-55'}`}>
                <span className="num w-[86px] shrink-0 rounded-lg bg-chip px-2 py-1 text-center text-[12.5px] font-semibold tracking-[0.04em]">{formataPlaca(v.placa)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{v.modelo || 'Viatura'}{v.ativo ? '' : ' · devolvida'}</span>
                  <span className="block truncate text-[11.5px] text-soft">{nomeTec(v.tecnico_id) ?? 'sem motorista fixo'}</span>
                </span>
                <Pencil size={14} className="shrink-0 text-faint" />
              </button>
            ))}
          </div>
        ))}
      </div>
    </Gaveta>
  )
}
