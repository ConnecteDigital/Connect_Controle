import '@fontsource/roboto/400.css'
import '@fontsource/roboto/500.css'
import type { CSSProperties } from 'react'
import type { OsRelatorio } from '@/lib/db/ordens'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import type { MetodoPagamento } from '@/lib/types'
import { CabecalhoEmpresa, Celula, CSS_DOCUMENTO, LINHA, T13, T8, T9, u } from './DocumentoOS'

/* =====================================================================
   Relatório de OS do Painel (para imprimir / salvar em PDF): resumo por
   base e a lista de OS do período, base por base, com subtotal de cada
   uma e o total geral. Mesmo papel da OS (A4, Roboto), laranja da marca.
   Valores para a empresa (terceirizado: só a parte da empresa), como no
   Painel.
   ===================================================================== */

const LARANJA = '#F97316'
const LINHA_LARANJA = `max(2px, ${u(2)}) solid ${LARANJA}`
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const CURTO: Record<MetodoPagamento, string> = {
  pix: 'Pix', dinheiro: 'Dinheiro', cartao_credito: 'Crédito', cartao_debito: 'Débito', boleto: 'Boleto', link_pagamento: 'Link',
}
const SITUACAO = { pago: 'Pago', parcial: 'Parcial', pendente: 'Pendente' } as const

/** "Pix + Crédito 3x" (a receber entra como "Boleto a receber") */
function formas(o: OsRelatorio): string {
  const l = o.pagamentos.filter((p) => p.valor > 0).map((p) => {
    const parc = (p.metodo === 'cartao_credito' || p.metodo === 'link_pagamento') && p.parcelas && p.parcelas > 1 ? ` ${p.parcelas}x` : ''
    return `${CURTO[p.metodo] ?? p.metodo}${parc}${p.pendente ? ' a receber' : ''}`
  })
  return [...new Set(l)].join(' + ') || '—'
}

export interface ResumoBase {
  praca_id: string
  nome: string
  /** contatos do período (Painel); null no relatório da tela de OS (ex.: por técnico) */
  contatos: number | null
  os: number
  faturado: number
  recebido: number
  a_receber: number
}

/** Resumo por base feito das próprias OS (tela de OS, filtro de técnico): sem contatos. */
export function resumoDasOs(os: OsRelatorio[], nomeDaBase: (id: string) => string): ResumoBase[] {
  const m = new Map<string, ResumoBase>()
  for (const o of os) {
    const r = m.get(o.praca_id) ?? { praca_id: o.praca_id, nome: nomeDaBase(o.praca_id), contatos: null, os: 0, faturado: 0, recebido: 0, a_receber: 0 }
    const rec = Math.min(o.valor_pago, o.valor_empresa)
    r.os += 1
    r.faturado += o.valor_empresa
    r.recebido += rec
    r.a_receber += Math.max(o.valor_empresa - rec, 0)
    m.set(o.praca_id, r)
  }
  const c = (v: number) => Math.round(v * 100) / 100
  return [...m.values()].map((r) => ({ ...r, faturado: c(r.faturado), recebido: c(r.recebido), a_receber: c(r.a_receber) }))
    .sort((a, b) => b.faturado - a.faturado || a.nome.localeCompare(b.nome))
}

const TD: CSSProperties = { ...T8, padding: `${u(4)} ${u(4)} ${u(3)} ${u(5)}`, verticalAlign: 'top' }
const NUM: CSSProperties = { ...TD, textAlign: 'right', whiteSpace: 'nowrap' }

export function DocumentoRelatorioOs({ periodo, datas, filtro, resumo, os, emitidoEm, className = '' }: {
  /** "Este mês" */
  periodo: string
  /** "01/12/2026 a 18/12/2026" */
  datas: string
  /** "Todas as bases" / "Rio de Janeiro" (+ marca) */
  filtro: string
  resumo: ResumoBase[]
  os: OsRelatorio[]
  /** "18/12/2026" */
  emitidoEm: string
  className?: string
}) {
  const comContatos = resumo.some((r) => r.contatos !== null)
  const tot = resumo.reduce((a, r) => ({
    contatos: a.contatos + (r.contatos ?? 0), os: a.os + r.os, faturado: a.faturado + r.faturado, recebido: a.recebido + r.recebido, a_receber: a.a_receber + r.a_receber,
  }), { contatos: 0, os: 0, faturado: 0, recebido: 0, a_receber: 0 })
  const bases = resumo.filter((r) => os.some((o) => o.praca_id === r.praca_id))

  return (
    <div className={`os-folha mx-auto max-w-[820px] ${className}`}>
      <style href="documento-os" precedence="default">{CSS_DOCUMENTO}</style>
      <article className="documento-os shadow-[0_1px_3px_rgba(0,0,0,.12),0_10px_30px_-12px_rgba(0,0,0,.25)]"
        style={{ width: '100%', minHeight: u(841.89), padding: `${u(41)} ${u(31)} ${u(30)} ${u(30)}` }}>

        <CabecalhoEmpresa />
        <div style={{ marginTop: u(14), borderTop: LINHA_LARANJA }} />

        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(18) }}>
          <div>
            <p className="m" style={{ ...T13, color: LARANJA }}>Relatório de OS</p>
            <p className="m" style={T9}>{filtro}</p>
          </div>
          <div>
            <p style={T9}>Período: {periodo} · {datas}</p>
            <p style={T9}>Emitido em: {emitidoEm}</p>
            <p style={T9}>{tot.os} OS · {formataDinheiro(tot.faturado)}</p>
          </div>
        </section>
        <p style={{ ...T8, marginTop: u(8) }}>
          OS pela data em que o serviço foi feito. Valores para a empresa (serviço terceirizado: só a parte da empresa).
        </p>

        {/* ------------------------------------------------ resumo por base */}
        <table style={{ width: '100%', marginTop: u(14) }}>
          <colgroup>
            <col />{comContatos && <col style={{ width: u(52) }} />}<col style={{ width: u(36) }} /><col style={{ width: u(80) }} />
            <col style={{ width: u(80) }} /><col style={{ width: u(76) }} /><col style={{ width: u(70) }} />
          </colgroup>
          <thead>
            <tr style={{ background: '#111', color: '#fff' }}>
              <Celula cab medio alinhar="left">Base</Celula>
              {comContatos && <Celula cab medio alinhar="right">Contatos</Celula>}
              <Celula cab medio alinhar="right">OS</Celula>
              <Celula cab medio alinhar="right">Faturado</Celula>
              <Celula cab medio alinhar="right">Recebido</Celula>
              <Celula cab medio alinhar="right">A receber</Celula>
              <Celula cab medio alinhar="right">Ticket</Celula>
            </tr>
          </thead>
          <tbody>
            {resumo.map((r) => (
              <tr key={r.praca_id} className="dos-bloco" style={{ borderBottom: LINHA }}>
                <td style={TD}>{r.nome}</td>
                {comContatos && <td style={NUM}>{r.contatos ?? '—'}</td>}
                <td style={NUM}>{r.os}</td>
                <td style={NUM}>{formataDinheiro(r.faturado)}</td>
                <td style={NUM}>{formataDinheiro(r.recebido)}</td>
                <td style={NUM}>{formataDinheiro(r.a_receber)}</td>
                <td style={NUM}>{r.os ? formataDinheiro(r.faturado / r.os) : '—'}</td>
              </tr>
            ))}
            {resumo.length > 1 && (
              <tr className="dos-bloco">
                <td className="m" style={{ ...TD, ...T9 }}>Total</td>
                {comContatos && <td className="m" style={{ ...NUM, ...T9 }}>{tot.contatos}</td>}
                <td className="m" style={{ ...NUM, ...T9 }}>{tot.os}</td>
                <td className="m" style={{ ...NUM, ...T9, background: LARANJA, color: '#111' }}>{formataDinheiro(tot.faturado)}</td>
                <td className="m" style={{ ...NUM, ...T9 }}>{formataDinheiro(tot.recebido)}</td>
                <td className="m" style={{ ...NUM, ...T9 }}>{formataDinheiro(tot.a_receber)}</td>
                <td className="m" style={{ ...NUM, ...T9 }}>{tot.os ? formataDinheiro(tot.faturado / tot.os) : '—'}</td>
              </tr>
            )}
          </tbody>
        </table>

        {!os.length && <p className="m" style={{ ...T9, marginTop: u(18) }}>Nenhuma OS no período.</p>}

        {/* ------------------------------------------------ OS de cada base */}
        {bases.map((b) => {
          const lista = os.filter((o) => o.praca_id === b.praca_id)
          const fat = lista.reduce((s, o) => s + o.valor_empresa, 0)
          const rec = lista.reduce((s, o) => s + Math.min(o.valor_pago, o.valor_empresa), 0)
          return (
            <section key={b.praca_id} style={{ marginTop: u(16) }}>
              <table style={{ width: '100%' }}>
                <colgroup>
                  <col style={{ width: u(54) }} /><col style={{ width: u(32) }} /><col /><col style={{ width: u(78) }} />
                  <col style={{ width: u(84) }} /><col style={{ width: u(44) }} /><col style={{ width: u(70) }} />
                </colgroup>
                <thead>
                  <tr className="dos-bloco">
                    <td colSpan={7} className="m" style={{ ...T9, padding: `${u(4)} ${u(5)}`, borderBottom: LINHA_LARANJA }}>
                      {b.nome} <span style={{ fontWeight: 400, color: '#555' }}>· {lista.length} OS · {formataDinheiro(fat)}</span>
                    </td>
                  </tr>
                  <tr style={{ background: '#111', color: '#fff' }}>
                    <Celula cab medio alinhar="left">OS</Celula>
                    <Celula cab medio alinhar="left">Data</Celula>
                    <Celula cab medio alinhar="left">Cliente</Celula>
                    <Celula cab medio alinhar="left">Técnico</Celula>
                    <Celula cab medio alinhar="left">Pagamento</Celula>
                    <Celula cab medio alinhar="left">Situação</Celula>
                    <Celula cab medio alinhar="right">Valor</Celula>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((o) => (
                    <tr key={o.id} className="dos-bloco" style={{ borderBottom: LINHA }}>
                      <td style={{ ...TD, whiteSpace: 'nowrap' }}>{o.numero}</td>
                      <td style={TD}>{dm(o.data_execucao)}</td>
                      <td style={TD}>{o.cliente ?? 'Cliente'} <span style={{ color: '#555' }}>· {o.chamado_numero}</span></td>
                      <td style={TD}>{[o.tecnico_nome, o.tecnico2_nome].filter(Boolean).join(' e ') || '—'}</td>
                      <td style={TD}>{formas(o)}</td>
                      <td style={{ ...TD, color: o.status_pagamento === 'pago' ? '#000' : '#b45309' }}>{SITUACAO[o.status_pagamento] ?? o.status_pagamento}</td>
                      <td style={NUM}>
                        {formataDinheiro(o.valor_empresa)}
                        {o.valor_empresa < o.total - 0.009 && <span style={{ display: 'block', color: '#555' }}>de {formataDinheiro(o.total)}</span>}
                      </td>
                    </tr>
                  ))}
                  <tr className="dos-bloco">
                    <td colSpan={6} className="m" style={{ ...T9, textAlign: 'right', padding: `${u(4)} ${u(6)} ${u(4)} 0` }}>
                      Subtotal {b.nome} · {lista.length} OS{fat - rec > 0.009 ? ` · a receber ${formataDinheiro(fat - rec)}` : ''}
                    </td>
                    <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(4)} ${u(4)}`, whiteSpace: 'nowrap' }}>{formataDinheiro(fat)}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          )
        })}

        {os.length > 0 && (
          <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(18), paddingTop: u(8), borderTop: LINHA }}>
            <div />
            <table style={{ width: '100%', alignSelf: 'start' }}>
              <colgroup><col /><col style={{ width: u(90) }} /></colgroup>
              <tbody>
                <tr style={{ borderBottom: LINHA }}>
                  <td style={{ ...T9, padding: `${u(3)} ${u(4)} ${u(3)} 0` }}>Recebido</td>
                  <td style={{ ...T9, textAlign: 'right', padding: `${u(3)} ${u(4)} ${u(3)} 0`, whiteSpace: 'nowrap' }}>{formataDinheiro(tot.recebido)}</td>
                </tr>
                <tr style={{ borderBottom: LINHA }}>
                  <td style={{ ...T9, padding: `${u(3)} ${u(4)} ${u(3)} 0` }}>A receber</td>
                  <td style={{ ...T9, textAlign: 'right', padding: `${u(3)} ${u(4)} ${u(3)} 0`, whiteSpace: 'nowrap' }}>{formataDinheiro(tot.a_receber)}</td>
                </tr>
                <tr>
                  <td className="m" style={{ ...T9, padding: `${u(5)} ${u(4)} ${u(5)} 0` }}>Total faturado · {tot.os} OS</td>
                  <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(5)} ${u(4)} ${u(5)} ${u(6)}`, whiteSpace: 'nowrap', background: LARANJA, color: '#111' }}>{formataDinheiro(tot.faturado)}</td>
                </tr>
              </tbody>
            </table>
          </section>
        )}
      </article>
    </div>
  )
}
