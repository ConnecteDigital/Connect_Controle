'use client'

import { useCallback, useState } from 'react'
import { ChevronRight, FlaskConical, ShieldAlert } from 'lucide-react'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { Vazio, chipFiltro } from '@/components/ui'
import { AreaPeek, FolhaLista, GrupoDia, linhaLista, selecionarNaUrl } from '@/components/peek'
import { abaDaNota, rotuloPeriodo, type AbaNota, type OsNota } from '@/lib/db/financeiro'
import {
  BarraFiltros, Pilula, TopoTela, ddmm, dinheiroCurto, rotuloDia, type FiltroTela, type PracaOpcao,
} from '@/app/(app)/financeiro/comum'
import { PeekNota, type ResumoConfig } from './PeekNota'

export interface TelaNotasProps {
  base: string
  filtro: FiltroTela
  hoje: string
  pracas: PracaOpcao[]
  marcas: { id: string; nome_curto: string; cor: string | null }[]
  itens: OsNota[]
  abaInicial?: AbaNota
  config: ResumoConfig
  /** master: mostra o atalho para a configuração */
  gestor: boolean
  /** OS aberta pela URL (?id=) */
  idInicial?: string | null
}

const PAGAMENTO: Record<OsNota['status_pagamento'], { rotulo: string; cor: string }> = {
  pago: { rotulo: 'Pago', cor: 'var(--st-executado)' },
  parcial: { rotulo: 'Parcial', cor: 'var(--warning)' },
  pendente: { rotulo: 'A receber', cor: 'var(--st-chamado)' },
}

const ROTULO_ABA: Record<AbaNota, string> = { sem: 'Sem nota', emitidas: 'Emitidas', erro: 'Com erro' }

export function TelaNotas({ base, filtro, hoje, pracas, marcas, itens, abaInicial = 'sem', config, gestor, idInicial = null }: TelaNotasProps) {
  const [aba, setAba] = useState<AbaNota>(abaInicial)
  const [selecionada, setSelecionada] = useState<string | null>(idInicial)
  const pracaNome = filtro.praca_id ? pracas.find((x) => x.id === filtro.praca_id)?.nome ?? 'Praça' : 'Rede toda'
  const quando = rotuloPeriodo(filtro.inicio, filtro.fim, hoje)
  const pracaDe = new Map(pracas.map((p) => [p.id, p.nome]))
  const marcaDe = new Map(marcas.map((m) => [m.id, m]))

  const porAba: Record<AbaNota, OsNota[]> = { sem: [], emitidas: [], erro: [] }
  for (const o of itens) porAba[abaDaNota(o)].push(o)
  const lista = porAba[aba]
  const semNotaValor = porAba.sem.reduce((s, o) => s + o.total, 0)
  const atual = itens.find((o) => o.os_id === selecionada) ?? null

  const abrir = (id: string | null) => { setSelecionada(id); selecionarNaUrl(id) }
  const fechar = useCallback(() => { setSelecionada(null); selecionarNaUrl(null) }, [])
  const trocaAba = (a: AbaNota) => { setAba(a); selecionarNaUrl(a === 'sem' ? null : a, 'aba') }

  const grupos: { dia: string; itens: OsNota[] }[] = []
  for (const o of lista) {
    const g = grupos[grupos.length - 1]
    if (g?.dia === o.data_execucao) g.itens.push(o)
    else grupos.push({ dia: o.data_execucao, itens: [o] })
  }

  const teste = config.ambiente === 'homologacao'

  const listaEl = (
    <FolhaLista
      titulo="OS executadas"
      sub={<>{pracaNome} · {quando} · toque numa OS para emitir a nota</>}
      direita={teste ? <Pilula cor="var(--warning)" className="!h-[26px] text-[11.5px]"><FlaskConical size={12} /> Modo teste</Pilula> : null}
      filtros={(['sem', 'emitidas', 'erro'] as AbaNota[]).map((a) => (
        <button key={a} type="button" onClick={() => trocaAba(a)} className={chipFiltro(aba === a)}>
          {a === 'erro' && porAba.erro.length > 0 && aba !== a && <span className="size-1.5 rounded-full bg-negative" />}
          {ROTULO_ABA[a]}
          <span className={`num ${aba === a ? 'opacity-60' : 'text-faint'}`}>{porAba[a].length}</span>
        </button>
      ))}
    >
      {config.certificado !== 'ok' && config.certificado !== 'vencendo' && (
        <Aviso icone={<ShieldAlert size={14} />} cor="var(--negative)">
          <b className="font-semibold text-fg">{config.certificado === 'vencido' ? 'Certificado digital vencido.' : 'Certificado digital ainda não enviado.'}</b>{' '}
          {gestor ? <>Envie em <a href="/configuracoes?aba=nota" className="font-semibold text-fg underline underline-offset-2">Configurações → Nota fiscal</a>.</> : 'Sem ele não dá para emitir. Avise o responsável.'}
        </Aviso>
      )}
      {teste && (
        <Aviso icone={<FlaskConical size={14} />} cor="var(--warning)">
          <b className="font-semibold text-fg">Modo teste.</b> As notas vão para o ambiente de testes da Receita e não valem como nota fiscal.
          {gestor ? <> Quando estiver tudo certo, mude para produção em <a href="/configuracoes?aba=nota" className="font-semibold text-fg underline underline-offset-2">Configurações → Nota fiscal</a>.</> : null}
        </Aviso>
      )}

      {!lista.length ? (
        <Vazio titulo={aba === 'sem' ? 'Nenhuma OS sem nota' : aba === 'erro' ? 'Nenhuma nota com erro' : 'Nenhuma nota emitida'}>
          {aba === 'emitidas' ? 'As notas emitidas no período aparecem aqui, com número e PDF.' : `Nada pendente ${quando}.`}
        </Vazio>
      ) : grupos.map((g) => (
        <div key={g.dia}>
          <GrupoDia>{rotuloDia(g.dia, hoje)} · {g.itens.length}</GrupoDia>
          {g.itens.map((o) => {
            const marca = marcaDe.get(o.marca_id)
            const pg = PAGAMENTO[o.status_pagamento]
            const on = o.os_id === selecionada
            return (
              <button key={o.os_id} type="button" onClick={() => abrir(o.os_id)} data-testid="linha-nota"
                className={`${linhaLista(on)} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 md:grid-cols-[96px_minmax(0,1.5fr)_minmax(0,1fr)_120px_118px_16px]`}>
                <span className="hidden md:block">
                  <span className="num block text-[12.5px] font-medium">{o.numero}</span>
                  <span className="num block text-[11.5px] text-faint">{ddmm(o.data_execucao)}</span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-semibold">{o.cliente ?? 'Cliente sem nome'}</span>
                  <span className="block truncate text-[12px] text-soft">
                    <span className="md:hidden"><span className="num">{o.numero}</span> · </span>
                    {[o.problema, o.bairro].filter(Boolean).join(' · ')}
                  </span>
                  {o.nota?.status === 'erro' && o.nota.mensagem && <span className="mt-0.5 block truncate text-[12px] text-negative">{o.nota.mensagem}</span>}
                </span>
                <span className="hidden min-w-0 items-center gap-1.5 truncate text-[12.5px] text-soft md:flex">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: marca?.cor ?? 'var(--foreground-faint)' }} />
                  <span className="truncate">{pracaDe.get(o.praca_id) ?? '—'} · {marca?.nome_curto ?? '—'}</span>
                </span>
                <span className="flex flex-col items-end gap-1 md:contents">
                  <span className="num text-right font-display text-[14.5px] font-semibold tracking-[-0.01em]">{formataDinheiro(o.total)}</span>
                  <span className="flex justify-end md:justify-self-end">
                    {aba === 'sem' ? <Pilula cor={pg.cor} className="!h-[22px] text-[11.5px]">{pg.rotulo}</Pilula>
                      : aba === 'erro' ? <Pilula cor="var(--negative)" className="!h-[22px] text-[11.5px]">Erro</Pilula>
                      : o.nota?.status === 'processando' ? <Pilula cor="var(--st-agendado)" className="!h-[22px] text-[11.5px]">Conferindo</Pilula>
                      : <Pilula cor="var(--st-executado)" className="!h-[22px] text-[11.5px]">Nº {o.nota?.numero ?? '—'}</Pilula>}
                  </span>
                </span>
                <ChevronRight size={15} className="hidden text-faint md:block" />
              </button>
            )
          })}
        </div>
      ))}
    </FolhaLista>
  )

  return (
    <>
      <TopoTela
        titulo="Notas fiscais."
        frase={porAba.sem.length ? <>{porAba.sem.length} {porAba.sem.length === 1 ? 'OS sem nota' : 'OS sem nota'} {quando}.</> : <>Todas as OS com nota {quando}.</>}
        sub={<>{pracaNome} · {dinheiroCurto(semNotaValor)} em serviços ainda sem nota{porAba.erro.length ? <> · <span className="text-negative">{porAba.erro.length} com erro</span></> : null}</>}
      />
      <BarraFiltros base={base} filtro={filtro} pracas={pracas} extra={{ aba: aba === 'sem' ? null : aba }} />
      <AreaPeek
        lista={listaEl}
        aberto={!!atual}
        aoFechar={fechar}
        peek={atual ? <PeekNota key={atual.os_id} os={atual} config={config} aoFechar={fechar} /> : null}
      />
    </>
  )
}

function Aviso({ icone, cor, children }: { icone: React.ReactNode; cor: string; children: React.ReactNode }) {
  return (
    <div className="mx-2 mb-2 mt-1 flex items-start gap-3 rounded-[18px] bg-surface-2 px-4 py-3 shadow-[inset_0_0_0_1px_var(--border)] sm:mx-2.5">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full" style={{ color: cor, background: `color-mix(in srgb, ${cor} 14%, transparent)` }}>{icone}</span>
      <p className="text-[12.5px] leading-snug text-soft">{children}</p>
    </div>
  )
}
