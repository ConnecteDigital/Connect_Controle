'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Printer } from 'lucide-react'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { btn, Iniciais, Kpi, Vazio } from '@/components/ui'
import { DocumentoPlantao, domingoDe } from '@/components/os/DocumentoPlantao'
import { ImpressaoPortal } from '@/components/os/ImpressaoPortal'
import type { ChamadoPlantao } from '@/lib/db/plantao'
import { TopoTela, ddmm, dinheiroCurto, dinheiroKpi } from '@/app/(app)/financeiro/comum'

/* =====================================================================
   Plantão de fim de semana: por atendente, quantos serviços saíram dos
   chamados que ela pegou no sábado/domingo — feitos depois ou não — e
   quanto faturaram. Base da comissão extra do plantão (a
   gerente fecha no fim do mês). Cada fim de semana abre o relatório para
   imprimir e anexar ao acerto.
   ===================================================================== */

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const REGRA = <>Entra todo serviço com chamado <b className="font-semibold text-fg">pego no sábado ou domingo</b> com o <b className="font-semibold text-fg">valor já pago</b>, não importa quando foi feito ou pago (pegou no sábado, fez na quinta, pagou na terça: entra). Pago pela metade entra a metade; o resto entra quando for pago. Pegou na sexta e agendou pro sábado: não entra.</>
const EM_ABERTO = new Set(['orcamento', 'agendado', 'no_local'])

interface Soma { chave: string; nome: string; pegos: number; feitos: number; faturado: number; abertos: number; pendentes: number; itens: ChamadoPlantao[] }

function somaPorAtendente(cs: ChamadoPlantao[]): Soma[] {
  const m = new Map<string, Soma>()
  for (const c of cs) {
    const chave = c.atendente_id ?? `nome:${c.atendente}`
    let s = m.get(chave)
    if (!s) { s = { chave, nome: c.atendente, pegos: 0, feitos: 0, faturado: 0, abertos: 0, pendentes: 0, itens: [] }; m.set(chave, s) }
    s.pegos++
    s.itens.push(c)
    if (c.feito) { s.feitos++; s.faturado += c.faturado }
    if (c.fora_motivo) s.pendentes++
    else if (!c.feito && EM_ABERTO.has(c.status)) s.abertos++
  }
  return [...m.values()].sort((a, b) => b.faturado - a.faturado || b.feitos - a.feitos)
}

/** "2026-12" ± n meses */
function outroMes(mes: string, n: number): string {
  const [y, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

const pct = (a: number, b: number) => (b > 0 ? `${Math.round((100 * a) / b)}%` : '—')

const linkMes = (mes: string) => `/comissoes?aba=plantao&mes=${mes}`

export function TelaPlantao({ mes, mesAtual, chamados, fds, emitidoEm }: {
  mes: string
  mesAtual: string
  chamados: ChamadoPlantao[]
  /** sábado do fim de semana aberto (relatório para imprimir) */
  fds?: string | null
  /** "15/12/2026" */
  emitidoEm: string
}) {
  if (fds) return <DetalheFds sabado={fds} chamados={chamados.filter((c) => c.fim_de_semana === fds)} emitidoEm={emitidoEm} />
  const [y, m] = mes.split('-').map(Number)
  const nomeMes = `${MESES[m - 1]} de ${y}`
  const total = somaPorAtendente(chamados)
  const feitos = total.reduce((s, a) => s + a.feitos, 0)
  const faturado = total.reduce((s, a) => s + a.faturado, 0)
  const abertos = total.reduce((s, a) => s + a.abertos, 0)
  const maior = Math.max(...total.map((a) => a.faturado), 1)
  const semanas = [...new Set(chamados.map((c) => c.fim_de_semana))].sort()

  return (
    <>
      <TopoTela
        titulo="Plantão."
        frase={feitos ? <>{dinheiroCurto(faturado)} em {feitos} {feitos === 1 ? 'serviço' : 'serviços'} de fim de semana.</> : <>Nenhum serviço de plantão ainda.</>}
        sub={REGRA}
        acoes={
          <div className="flex items-center gap-1 rounded-full bg-surface p-1 shadow-sombra">
            <Link href={linkMes(outroMes(mes, -1))} scroll={false} aria-label="Mês anterior" className="grid size-8 place-items-center rounded-full text-soft hover:bg-chip hover:text-fg"><ChevronLeft size={16} /></Link>
            <span className="min-w-[132px] text-center text-[13px] font-semibold capitalize">{nomeMes}</span>
            {mes < mesAtual
              ? <Link href={linkMes(outroMes(mes, 1))} scroll={false} aria-label="Próximo mês" className="grid size-8 place-items-center rounded-full text-soft hover:bg-chip hover:text-fg"><ChevronRight size={16} /></Link>
              : <span className="size-8" />}
          </div>
        }
      />

      <div className="mb-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <Kpi label="Faturado no plantão" valor={dinheiroKpi(faturado)} destaque detalhe={`${semanas.length} ${semanas.length === 1 ? 'fim de semana' : 'fins de semana'}`} />
        <Kpi label="Serviços feitos" valor={feitos} detalhe={`de ${chamados.length} chamados pegos`} />
        <Kpi label="Conversão" valor={pct(feitos, chamados.length)} detalhe="feitos ÷ pegos" />
        <Kpi label="Ainda em aberto" valor={abertos} detalhe={abertos ? 'agendados/orçamento: podem entrar' : 'nada pendente'} />
      </div>

      <section className="rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
        <header className="mb-3">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.01em]">Por atendente · <span className="capitalize">{MESES[m - 1]}</span></h2>
          <p className="mt-0.5 text-[12.5px] text-faint">toque na atendente para ver os serviços</p>
        </header>
        {!total.length ? (
          <Vazio titulo="Nenhum chamado de fim de semana">Nenhum chamado foi pego em sábado ou domingo neste mês.</Vazio>
        ) : total.map((a) => <LinhaAtendente key={a.chave} a={a} maior={maior} />)}
      </section>

      {semanas.length > 0 && (
        <section className="mt-3.5 grid gap-3.5 md:grid-cols-2">
          {semanas.map((sab) => {
            const linhas = somaPorAtendente(chamados.filter((c) => c.fim_de_semana === sab))
            const fat = linhas.reduce((s, a) => s + a.faturado, 0)
            const fe = linhas.reduce((s, a) => s + a.feitos, 0)
            return (
              <Link key={sab} href={`/comissoes?aba=plantao&mes=${mes}&fds=${sab}`}
                className="group rounded-[26px] bg-surface p-5 shadow-sombra transition-shadow hover:shadow-[0_0_0_2px_var(--primary)]">
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <h3 className="font-display text-[15px] font-semibold">Sáb {ddmm(sab)} e Dom {ddmm(domingoDe(sab))}</h3>
                  <span className="num text-[13px] font-semibold">{formataDinheiro(fat)} <span className="font-normal text-faint">· {fe} feitos</span></span>
                </div>
                {linhas.map((a) => (
                  <div key={a.chave} className="flex items-center justify-between gap-3 border-b border-line py-2 text-[13px] last:border-0">
                    <span className="min-w-0 truncate font-medium">{a.nome}</span>
                    <span className="num shrink-0 text-soft">{a.feitos} de {a.pegos} · <b className="font-semibold text-fg">{formataDinheiro(a.faturado)}</b></span>
                  </div>
                ))}
                <p className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-primary-ink group-hover:underline">
                  <Printer size={14} /> Ver todos os serviços e imprimir
                </p>
              </Link>
            )
          })}
        </section>
      )}
    </>
  )
}

function LinhaAtendente({ a, maior }: { a: Soma; maior: number }) {
  const [aberta, setAberta] = useState(false)
  const feitos = a.itens.filter((c) => c.feito)
  return (
    <div className="border-b border-line last:border-0">
      <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta}
        className="grid w-full grid-cols-[36px_minmax(0,1fr)_auto_16px] items-center gap-x-3 py-3 text-left">
        <Iniciais nome={a.nome} cor="var(--primary-ink)" />
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-semibold">{a.nome}</span>
          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-chip">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${(100 * a.faturado) / maior}%` }} />
          </span>
          <span className="mt-1 block truncate text-[12px] text-soft">
            <span className="num">{a.feitos}</span> {a.feitos === 1 ? 'serviço feito' : 'serviços feitos'} de <span className="num">{a.pegos}</span> pegos · {pct(a.feitos, a.pegos)}
            {a.pendentes > 0 && <> · <span className="num">{a.pendentes}</span> aguardando pagamento</>}
            {a.abertos > 0 && <> · <span className="num">{a.abertos}</span> em aberto</>}
          </span>
        </span>
        <span className="num font-display text-[17px] font-bold tracking-[-0.01em]">{formataDinheiro(a.faturado)}</span>
        <ChevronDown size={16} className={`text-faint transition-transform ${aberta ? 'rotate-180' : ''}`} />
      </button>
      {aberta && (
        <div className="mb-3 ml-12 rounded-2xl bg-surface-2 px-3 py-1 shadow-[inset_0_0_0_1px_var(--border)]">
          {!feitos.length ? <p className="py-2 text-[12.5px] text-faint">Nenhum serviço feito ainda.</p> : feitos.map((c) => (
            <Link key={c.chamado_id} href={`/chamados?id=${c.chamado_id}`} className="flex items-center gap-3 border-b border-line py-2 text-[12.5px] last:border-0 hover:opacity-80">
              <span className="num w-[64px] shrink-0 text-soft">{c.numero}</span>
              <span className="min-w-0 flex-1 truncate">
                {c.cliente ?? 'Cliente'} <span className="text-faint">· pego {ddmm(c.data_contato)}{c.data_execucao ? ` · feito ${ddmm(c.data_execucao)}` : ''}{c.pago_em ? ` · pago ${ddmm(c.pago_em)}` : ' · a receber'}{c.praca ? ` · ${c.praca}` : ''}</span>
              </span>
              <span className="num shrink-0 font-semibold">{formataDinheiro(c.faturado)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

/** Um fim de semana aberto: o relatório (o mesmo que sai na impressão) + o que aguarda pagamento ou ainda está em aberto. */
function DetalheFds({ sabado, chamados, emitidoEm }: { sabado: string; chamados: ChamadoPlantao[]; emitidoEm: string }) {
  const abertos = chamados.filter((c) => !c.feito && !c.fora_motivo && EM_ABERTO.has(c.status))
  const pendentes = chamados.filter((c) => c.fora_motivo)
  const total = chamados.reduce((s, c) => s + (c.feito ? c.faturado : 0), 0)
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <Link href={linkMes(sabado.slice(0, 7))} scroll={false} className="inline-flex items-center gap-1.5 text-[12.5px] text-soft transition-colors hover:text-fg">
            <ArrowLeft size={14} /> Plantão do mês
          </Link>
          <h1 className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em]">
            Sáb {ddmm(sabado)} e Dom {ddmm(domingoDe(sabado))} · <span className="num">{formataDinheiro(total)}</span>
          </h1>
          <p className="mt-0.5 max-w-[640px] text-[12.5px] text-soft">{REGRA}</p>
        </div>
        <button type="button" onClick={() => window.print()} className={btn.primario}>
          <Printer size={15} /> Imprimir
        </button>
      </div>

      <DocumentoPlantao sabado={sabado} chamados={chamados} emitidoEm={emitidoEm} className="print:hidden" />
      <ImpressaoPortal><DocumentoPlantao sabado={sabado} chamados={chamados} emitidoEm={emitidoEm} /></ImpressaoPortal>

      {pendentes.length > 0 && (
        <section className="mx-auto mt-4 max-w-[820px] rounded-[26px] bg-surface p-5 shadow-sombra print:hidden">
          <h2 className="font-display text-[15px] font-semibold">Aguardando pagamento · {pendentes.length}</h2>
          <p className="mt-0.5 text-[12.5px] text-faint">O que o cliente ainda não pagou destes serviços. Pago em parte: a parte paga já está no relatório e o resto entra quando o pagamento for lançado. Não sai na impressão.</p>
          <div className="mt-2">
            {pendentes.map((c) => (
              <Link key={c.chamado_id} href={`/chamados?id=${c.chamado_id}`} className="flex items-center gap-3 border-b border-line py-2 text-[12.5px] last:border-0 hover:opacity-80">
                <span className="num w-[64px] shrink-0 text-soft">{c.numero}</span>
                <span className="min-w-0 flex-1 truncate">{c.cliente ?? 'Cliente'} <span className="text-faint">· {c.atendente}{c.praca ? ` · ${c.praca}` : ''}</span></span>
                <span className="num shrink-0 text-soft">falta {formataDinheiro(c.fora_valor)}{c.faturado > 0 && <span className="text-faint"> · pago {formataDinheiro(c.faturado)}</span>}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {abertos.length > 0 && (
        <section className="mx-auto mt-4 max-w-[820px] rounded-[26px] bg-surface p-5 shadow-sombra print:hidden">
          <h2 className="font-display text-[15px] font-semibold">Ainda em aberto · {abertos.length}</h2>
          <p className="mt-0.5 text-[12.5px] text-faint">Chamados deste plantão em orçamento ou agendados. Se virarem serviço, entram no relatório. Não saem na impressão.</p>
          <div className="mt-2">
            {abertos.map((c) => (
              <Link key={c.chamado_id} href={`/chamados?id=${c.chamado_id}`} className="flex items-center gap-3 border-b border-line py-2 text-[12.5px] last:border-0 hover:opacity-80">
                <span className="num w-[64px] shrink-0 text-soft">{c.numero}</span>
                <span className="min-w-0 flex-1 truncate">{c.cliente ?? 'Cliente'} <span className="text-faint">· {c.atendente}{c.praca ? ` · ${c.praca}` : ''}</span></span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
