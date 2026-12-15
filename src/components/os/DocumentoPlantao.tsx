import '@fontsource/roboto/400.css'
import '@fontsource/roboto/500.css'
import type { CSSProperties } from 'react'
import type { ChamadoPlantao } from '@/lib/db/plantao'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { CabecalhoEmpresa, Celula, CSS_DOCUMENTO, LINHA, T13, T8, T9, u } from './DocumentoOS'

/* =====================================================================
   Relatório do plantão de um fim de semana (para anexar ao acerto das
   atendentes): os serviços já pagos dos chamados pegos no sábado/domingo
   (feitos e pagos quando for), separados por atendente, com subtotal de cada uma e o total geral.
   Mesmo papel da OS (A4, Roboto), com o laranja da marca.
   ===================================================================== */

const LARANJA = '#F97316'
/** desconto aplicado sobre o total do fim de semana (pedido da gerência) */
const DESCONTO = 0.1
const LINHA_LARANJA = `max(2px, ${u(2)}) solid ${LARANJA}`
const dm = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—')
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

export function domingoDe(sab: string): string {
  const d = new Date(`${sab}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

export interface GrupoPlantao { chave: string; nome: string; itens: ChamadoPlantao[]; total: number }

/** Só os chamados que viraram serviço pago, por atendente — maior total primeiro. */
export function gruposPlantao(cs: ChamadoPlantao[]): GrupoPlantao[] {
  const m = new Map<string, GrupoPlantao>()
  for (const c of cs) {
    if (!c.feito) continue
    const chave = c.atendente_id ?? `nome:${c.atendente}`
    let g = m.get(chave)
    if (!g) { g = { chave, nome: c.atendente, itens: [], total: 0 }; m.set(chave, g) }
    g.itens.push(c)
    g.total += c.faturado
  }
  return [...m.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome))
}

const TD: CSSProperties = { ...T8, padding: `${u(4)} ${u(4)} ${u(3)} ${u(5)}`, verticalAlign: 'top' }

export function DocumentoPlantao({ sabado, chamados, emitidoEm, className = '' }: {
  sabado: string
  chamados: ChamadoPlantao[]
  /** "15/12/2026" */
  emitidoEm: string
  className?: string
}) {
  const grupos = gruposPlantao(chamados)
  const total = grupos.reduce((s, g) => s + g.total, 0)
  const qtd = grupos.reduce((s, g) => s + g.itens.length, 0)
  const desconto = Math.round(total * DESCONTO * 100) / 100
  const domingo = domingoDe(sabado)

  return (
    <div className={`os-folha mx-auto max-w-[820px] ${className}`}>
      <style href="documento-os" precedence="default">{CSS_DOCUMENTO}</style>
      <article className="documento-os shadow-[0_1px_3px_rgba(0,0,0,.12),0_10px_30px_-12px_rgba(0,0,0,.25)]"
        style={{ width: '100%', minHeight: u(841.89), padding: `${u(41)} ${u(31)} ${u(30)} ${u(30)}` }}>

        <CabecalhoEmpresa />
        <div style={{ marginTop: u(14), borderTop: LINHA_LARANJA }} />

        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(18) }}>
          <div>
            <p className="m" style={{ ...T13, color: LARANJA }}>Relatório de plantão</p>
            <p className="m" style={T9}>Sábado {dataBR(sabado)} e domingo {dataBR(domingo)}</p>
          </div>
          <div>
            <p style={T9}>Referente: comissão de plantão das atendentes</p>
            <p style={T9}>Emitido em: {emitidoEm}</p>
            <p style={T9}>{qtd} {qtd === 1 ? 'serviço' : 'serviços'} · {formataDinheiro(total - desconto)} (com desconto de {DESCONTO * 100}%)</p>
          </div>
        </section>
        <p style={{ ...T8, marginTop: u(8) }}>
          Entram os serviços com chamado pego no sábado ou no domingo, pelo valor já pago, mesmo que feitos ou pagos depois. Pago em parte entra só a parte paga. Chamado pego na sexta
          não entra. Valores líquidos para a empresa (sem a parte de terceiros).
        </p>

        {!grupos.length && <p className="m" style={{ ...T9, marginTop: u(18) }}>Nenhum serviço pago deste fim de semana ainda.</p>}

        {grupos.map((g) => (
          <section key={g.chave} style={{ marginTop: u(14) }}>
            <table style={{ width: '100%' }}>
              <colgroup>
                <col style={{ width: u(48) }} /><col style={{ width: u(48) }} /><col /><col style={{ width: u(34) }} />
                <col style={{ width: u(34) }} /><col style={{ width: u(46) }} /><col style={{ width: u(66) }} /><col style={{ width: u(72) }} />
              </colgroup>
              <thead>
                <tr className="dos-bloco">
                  <td colSpan={8} className="m" style={{ ...T9, padding: `${u(4)} ${u(5)}`, borderBottom: LINHA_LARANJA }}>{g.nome}</td>
                </tr>
                <tr style={{ background: '#111', color: '#fff' }}>
                  <Celula cab medio alinhar="left">Chamado</Celula>
                  <Celula cab medio alinhar="left">OS</Celula>
                  <Celula cab medio alinhar="left">Cliente</Celula>
                  <Celula cab medio>Pego</Celula>
                  <Celula cab medio>Feito</Celula>
                  <Celula cab medio>Pago</Celula>
                  <Celula cab medio alinhar="left">Forma</Celula>
                  <Celula cab medio alinhar="right">Valor</Celula>
                </tr>
              </thead>
              <tbody>
                {g.itens.map((c) => (
                  <tr key={c.chamado_id} className="dos-bloco" style={{ borderBottom: LINHA }}>
                    <td style={TD}>{c.numero ?? '—'}</td>
                    <td style={TD}>{c.os_numeros ?? '—'}</td>
                    <td style={TD}>{c.cliente ?? 'Cliente'}{c.praca ? <span style={{ color: '#555' }}> · {c.praca}</span> : null}</td>
                    <td style={{ ...TD, textAlign: 'center' }}>{dm(c.data_contato)}</td>
                    <td style={{ ...TD, textAlign: 'center' }}>{dm(c.data_execucao)}</td>
                    <td style={{ ...TD, textAlign: 'center', whiteSpace: 'nowrap' }}>{c.pago_em ? dm(c.pago_em) : 'a receber'}</td>
                    <td style={TD}>{c.formas ?? '—'}</td>
                    <td style={{ ...TD, textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {formataDinheiro(c.faturado)}
                      {c.valor_os - c.faturado > 0.009 && <span style={{ display: 'block', color: '#555' }}>de {formataDinheiro(c.valor_os)}</span>}
                    </td>
                  </tr>
                ))}
                <tr className="dos-bloco">
                  <td colSpan={7} className="m" style={{ ...T9, textAlign: 'right', padding: `${u(4)} ${u(6)} ${u(4)} 0` }}>
                    Subtotal {g.nome} · {g.itens.length} {g.itens.length === 1 ? 'serviço' : 'serviços'}
                  </td>
                  <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(4)} ${u(4)}`, whiteSpace: 'nowrap' }}>{formataDinheiro(g.total)}</td>
                </tr>
              </tbody>
            </table>
          </section>
        ))}

        {grupos.length > 0 && (
          <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(18), paddingTop: u(8), borderTop: LINHA }}>
            <div />
            <table style={{ width: '100%', alignSelf: 'start' }}>
              <colgroup><col /><col style={{ width: u(40) }} /><col style={{ width: u(80) }} /></colgroup>
              <tbody>
                {grupos.map((g) => (
                  <tr key={g.chave} style={{ borderBottom: LINHA }}>
                    <td style={{ ...T9, padding: `${u(3)} ${u(4)} ${u(3)} 0` }}>{g.nome}</td>
                    <td style={{ ...T9, textAlign: 'center', padding: `${u(3)} 0` }}>{g.itens.length}</td>
                    <td style={{ ...T9, textAlign: 'right', padding: `${u(3)} ${u(4)} ${u(3)} 0`, whiteSpace: 'nowrap' }}>{formataDinheiro(g.total)}</td>
                  </tr>
                ))}
                <tr style={{ borderBottom: LINHA }}>
                  <td className="m" style={{ ...T9, padding: `${u(4)} ${u(4)} ${u(4)} 0` }}>Subtotal</td>
                  <td className="m" style={{ ...T9, textAlign: 'center', padding: `${u(4)} 0` }}>{qtd}</td>
                  <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(4)} ${u(4)} ${u(4)} 0`, whiteSpace: 'nowrap' }}>{formataDinheiro(total)}</td>
                </tr>
                <tr style={{ borderBottom: LINHA }}>
                  <td style={{ ...T9, padding: `${u(4)} ${u(4)} ${u(4)} 0` }}>Desconto ({DESCONTO * 100}%)</td>
                  <td />
                  <td style={{ ...T9, textAlign: 'right', padding: `${u(4)} ${u(4)} ${u(4)} 0`, whiteSpace: 'nowrap' }}>- {formataDinheiro(desconto)}</td>
                </tr>
                <tr>
                  <td className="m" style={{ ...T9, padding: `${u(5)} ${u(4)} ${u(5)} 0` }}>Total do fim de semana</td>
                  <td />
                  <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(5)} ${u(4)} ${u(5)} ${u(6)}`, whiteSpace: 'nowrap', background: LARANJA, color: '#111' }}>{formataDinheiro(total - desconto)}</td>
                </tr>
              </tbody>
            </table>
          </section>
        )}

        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: u(40), marginTop: u(28) }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ borderTop: LINHA }} />
            <p className="m" style={{ ...T9, marginTop: u(4) }}>Conferido por (gerência)</p>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ borderTop: LINHA }} />
            <p className="m" style={{ ...T9, marginTop: u(4) }}>Data</p>
          </div>
        </section>
      </article>
    </div>
  )
}
