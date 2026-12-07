'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronDown, Sparkles } from 'lucide-react'
import { Kpi } from '@/components/ui'
import { FiltroPeriodo } from '@/components/FiltroPeriodo'
import type { ChavePeriodo } from '@/lib/domain/periodo'
import { COTACAO_DOLAR, ROTULOS_CHAMADO, ROTULOS_OS, comparaCampos, type LinhaUsoIA, type ResumoUsoIA } from '@/lib/domain/ia-uso'
import { n, pct } from '../painel/formato'

/* =====================================================================
   Uso da IA (só master). Custo em reais é aproximado (dólar fixo); o
   valor exato é o do Google AI Studio (Billing), que demora umas horas.
   ===================================================================== */

const reais = (usd: number) => {
  const v = usd * COTACAO_DOLAR
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: v < 0.1 && v > 0 ? 3 : 2, maximumFractionDigits: v < 0.1 && v > 0 ? 3 : 2 })
}
const ORIGEM: Record<string, string> = { gravacao: 'Gravação', texto: 'Conversa colada', arquivo: 'Áudio do WhatsApp' }
const rotulo = (tipo: 'chamado' | 'os', campo: string) => (tipo === 'os' ? ROTULOS_OS : ROTULOS_CHAMADO)[campo] ?? campo
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function UsoIA({ per, inicio, fim, periodoTexto, resumo: r, linhas }: {
  per: ChavePeriodo
  inicio: string
  fim: string
  periodoTexto: string
  resumo: ResumoUsoIA
  linhas: LinhaUsoIA[]
}) {
  return (
    <div className="flex flex-col gap-3.5 pb-4">
      <header className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div className="min-w-0">
          <h1 className="font-display text-[30px] font-bold leading-[1.04] tracking-[-0.04em] sm:text-[40px]">
            Uso da IA.<br /><span className="text-faint">Quem usa e quanto custa.</span>
          </h1>
          <p className="num mt-2 text-[13.5px] text-soft">{periodoTexto} · {n(r.usos)} {r.usos === 1 ? 'uso' : 'usos'}</p>
        </div>
        <FiltroPeriodo chave={per} de={inicio} ate={fim} limpar={[]} />
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Usos" valor={n(r.usos)} detalhe={`${n(r.salvos)} salvos${r.erros ? ` · ${n(r.erros)} com erro` : ''}`} />
        <Kpi label="Custo (aprox.)" valor={reais(r.custoUsd)} destaque detalhe={r.usos ? `${reais(r.custoUsd / r.usos)} por uso` : 'nenhum uso'} />
        <Kpi label="Acerto da IA" valor={r.acerto == null ? '—' : pct(100 * r.acerto, 0)} detalhe="campos que ficaram como a IA pôs" />
        <Kpi label="Como usam" valor={n(r.porTipo.chamado)} detalhe={`chamados · ${n(r.porTipo.os)} OS`} />
      </div>

      {r.usos === 0 ? (
        <section className="rounded-[26px] bg-surface px-6 py-16 text-center shadow-sombra">
          <p className="font-display text-[16px] font-semibold">Ninguém usou a IA no período</p>
          <p className="mt-1 text-[13px] text-soft">O uso começa a contar a partir de hoje (07/12/2026).</p>
        </section>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3.5 lg:grid-cols-2">
            <Secao titulo="Por atendente" sub="Acerto = campos que ela salvou do jeito que a IA preencheu">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[11.5px] text-faint">
                    <th className="pb-2 font-medium">Quem</th>
                    <th className="pb-2 text-right font-medium">Usos</th>
                    <th className="pb-2 text-right font-medium">Salvos</th>
                    <th className="pb-2 text-right font-medium">Acerto</th>
                    <th className="pb-2 text-right font-medium">Custo</th>
                  </tr>
                </thead>
                <tbody className="num">
                  {r.pessoas.map((p) => (
                    <tr key={p.id} className="border-t border-line" data-testid="ia-pessoa">
                      <td className="py-2 pr-2 font-medium">{p.nome}</td>
                      <td className="py-2 text-right">{n(p.usos)}</td>
                      <td className="py-2 text-right">{n(p.salvos)}</td>
                      <td className="py-2 text-right">{p.acerto == null ? '—' : pct(100 * p.acerto, 0)}</td>
                      <td className="py-2 text-right text-soft">{reais(p.custo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-[12px] text-faint">
                {ORIGEM.gravacao}: {n(r.porOrigem.gravacao)} · {ORIGEM.texto}: {n(r.porOrigem.texto)} · {ORIGEM.arquivo}: {n(r.porOrigem.arquivo)}
              </p>
            </Secao>

            <Secao titulo="Onde a IA mais erra" sub="O que as atendentes tiveram que mudar depois da IA">
              {r.campos.length === 0 ? (
                <p className="text-[13px] text-soft">{r.salvos ? 'Nada: tudo foi salvo como a IA preencheu.' : 'Ainda nenhum chamado/OS salvo depois da IA.'}</p>
              ) : (
                <ul className="flex flex-col">
                  {r.campos.slice(0, 12).map((c) => (
                    <li key={`${c.tipo}:${c.campo}`} className="flex items-baseline justify-between gap-3 border-t border-line py-2 text-[13px] first:border-t-0">
                      <span className="font-medium">{rotulo(c.tipo, c.campo)}{c.tipo === 'os' && <span className="ml-1.5 text-[11px] font-normal text-faint">OS</span>}</span>
                      <span className="num text-right text-soft">
                        {c.corrigido > 0 && <>corrigiu {n(c.corrigido)}x</>}
                        {c.corrigido > 0 && c.faltou > 0 && ' · '}
                        {c.faltou > 0 && <>IA não pegou {n(c.faltou)}x</>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Secao>
          </div>

          <Secao titulo="Últimos usos" sub="Toque para ver o que a IA preencheu e o que foi salvo">
            <ul className="-mx-1 flex flex-col">
              {linhas.map((l) => <Uso key={l.id} l={l} />)}
            </ul>
          </Secao>
          <p className="px-1 text-[12px] text-faint">
            Custo aproximado (dólar a R$ {COTACAO_DOLAR.toFixed(2).replace('.', ',')}). O valor exato é o do Google AI Studio, que demora algumas horas para aparecer.
          </p>
        </>
      )}
    </div>
  )
}

function Secao({ titulo, sub, children }: { titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
      <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">{titulo}</h2>
      {sub && <p className="mt-0.5 text-[12.5px] text-faint">{sub}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Uso({ l }: { l: LinhaUsoIA }) {
  const [aberto, setAberto] = useState(false)
  const d = l.final ? comparaCampos(l.sugerido, l.final) : null
  const mudou = d ? d.corrigidos.length + d.faltou.length : 0
  const situacao = !l.ok
    ? <span className="text-negative">Erro: {l.erro}</span>
    : !l.final
      ? <span className="text-faint">não salvo</span>
      : mudou === 0
        ? <span className="text-positive">salvo sem mudar nada</span>
        : <span>{mudou} {mudou === 1 ? 'campo mudado' : 'campos mudados'}</span>
  return (
    <li className="border-t border-line first:border-t-0" data-testid="ia-uso">
      <button type="button" onClick={() => setAberto((v) => !v)} disabled={!d}
        className="flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left text-[13px] enabled:hover:bg-chip/60">
        <Sparkles size={14} className="shrink-0 text-primary" />
        <span className="num w-[86px] shrink-0 text-soft">{quando(l.criado_em)}</span>
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">{l.usuario_nome ?? '—'}</span>
          <span className="text-soft"> · {l.tipo === 'os' ? 'OS' : 'Chamado'}{l.origem ? ` · ${ORIGEM[l.origem]}` : ''}</span>
          {l.chamado_numero && l.chamado_id && (
            <Link href={`/chamados/${l.chamado_id}`} onClick={(e) => e.stopPropagation()} className="num ml-1.5 text-primary-ink underline-offset-2 hover:underline">{l.chamado_numero}</Link>
          )}
        </span>
        <span className="hidden shrink-0 text-[12.5px] sm:inline">{situacao}</span>
        <span className="num w-[64px] shrink-0 text-right text-soft">{reais(l.custo_usd)}</span>
        <ChevronDown size={14} className={`shrink-0 text-faint transition-transform ${aberto ? 'rotate-180' : ''} ${d ? '' : 'opacity-0'}`} />
      </button>
      <p className="pb-2 pl-[118px] text-[12px] sm:hidden">{situacao}</p>
      {aberto && d && (
        <div className="mb-3 overflow-x-auto rounded-2xl bg-chip/50 p-3">
          {mudou === 0 ? (
            <p className="text-[12.5px] text-soft">Tudo foi salvo do jeito que a IA preencheu ({d.iguais} campos).</p>
          ) : (
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="text-left text-[11px] text-faint">
                  <th className="pb-1.5 pr-3 font-medium">Campo</th>
                  <th className="pb-1.5 pr-3 font-medium">A IA pôs</th>
                  <th className="pb-1.5 font-medium">Foi salvo</th>
                </tr>
              </thead>
              <tbody>
                {[...d.corrigidos, ...d.faltou].map((x) => (
                  <tr key={x.campo} className="border-t border-line align-top">
                    <td className="py-1.5 pr-3 font-medium">{rotulo(l.tipo, x.campo)}</td>
                    <td className="py-1.5 pr-3 text-soft">{x.ia ?? <span className="text-faint">vazio</span>}</td>
                    <td className="py-1.5">{x.final ?? <span className="text-faint">vazio</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {d.iguais > 0 && mudou > 0 && <p className="mt-2 text-[11.5px] text-faint">Os outros {d.iguais} campos ficaram como a IA pôs.</p>}
        </div>
      )}
    </li>
  )
}
