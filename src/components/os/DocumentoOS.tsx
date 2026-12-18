import '@fontsource/roboto/400.css'
import '@fontsource/roboto/500.css'
import type { CSSProperties, ReactNode } from 'react'
import type { DocumentoOSDados } from '@/lib/db/os-virtual'
import { ROTULO_METODO } from '@/lib/db/ordens'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { dataBR } from '@/lib/domain/formato'
import { EMISSOR_OS, textoFornecedor, textoGarantia } from '@/lib/domain/emissor-os'
import { formataTelefone } from '@/lib/domain/telefone'

/* =====================================================================
   Documento da ordem de serviço — réplica do PDF da empresa (Ordem de
   Serviço Nº 000843, gerado em pdfmake). Medidas tiradas do próprio PDF:
   folha A4 (595,28 × 841,89 pt), margens 40 / 31 / — / 30 pt, Roboto
   Medium e Regular em 13, 9 e 8 pt, linhas de 1 pt, logo de 95 pt,
   assinatura 150 × 70 pt.
   Tudo é medido em "pontos do PDF" (--u): na impressão 1 ponto = 1pt; na
   tela a folha inteira escala para caber na largura disponível.
   Sem 'use client' — serve para a página pública, a interna e a prévia.
   ===================================================================== */

export const CSS_DOCUMENTO = `
@page { size: A4; margin: 41pt 31pt 30pt 30pt; }
.os-folha { container-type: inline-size; width: 100%; }
.documento-os {
  --u: calc(100cqw / 595.28);
  -webkit-print-color-adjust: exact; print-color-adjust: exact; color-scheme: light;
  font-family: Roboto, Arial, sans-serif; font-weight: 400; letter-spacing: normal;
  line-height: 1.1719; color: #000; background: #fff;
  font-feature-settings: normal; font-variant-numeric: normal; text-rendering: geometricPrecision;
}
.documento-os * { letter-spacing: normal; }
.documento-os p { margin: 0; }
.documento-os .m { font-weight: 500; }
.documento-os table { border-collapse: collapse; border-spacing: 0; table-layout: fixed; }
@media print {
  html, body { background: #fff !important; }
  .os-folha { container-type: normal; }
  .documento-os { --u: 1pt; width: 534.28pt !important; min-height: 0 !important; padding: 0 !important;
    box-shadow: none !important; margin: 0 !important; }
  .documento-os .dos-bloco { break-inside: avoid; }
}
`

const DATA_HORA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
})
export const QTD = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

/** "2026-11-30T17:32:10Z" → "30/11/2026 às 14:32" (horário de Brasília) */
export function dataHoraAssinatura(iso: string): string {
  const p = Object.fromEntries(DATA_HORA.formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `${p.day}/${p.month}/${p.year} às ${p.hour}:${p.minute}`
}

/** "OS-000843" → "000843" */
export function numeroOs(numero: string): string {
  return numero.replace(/^OS-/i, '')
}

/** "Cpf" para 11 dígitos, "Cnpj" para o resto — como no PDF. */
export function rotuloDocumento(doc: string): string {
  return doc.replace(/\D/g, '').length === 11 ? 'Cpf' : 'Cnpj'
}

/** Palavras que só repetem a forma de pagamento ("Pagamento via cartão de crédito em 3x"). */
const SO_FORMA = /\b(pagamentos?|pago|paga|efetuado|realizado|feito|via|no|na|em|de|do|e|com|a|vista|avista|cartao|credito|debito|pix|dinheiro|especie|boleto|transferencia|\d{1,2}\s*x|x)\b/g

function textoPagamento(os: DocumentoOSDados): string[] {
  // as linhas lançadas (forma, parcelas e valor) saem sempre — é o que o financeiro confere
  const linhas = (os.pagamentos ?? []).filter((p) => p && p.valor > 0).map((p) => {
    const parc = (p.metodo === 'cartao_credito' || p.metodo === 'link_pagamento') && p.parcelas && p.parcelas > 1 ? ` EM ${p.parcelas}X` : ''
    // link com juros: o cliente vê o total que pagou no cartão (o líquido que entrou é só interno)
    const juros = p.metodo === 'link_pagamento' && p.juros && p.valor_cobrado && p.valor_cobrado > p.valor
      ? ` (TOTAL COBRADO NO CARTÃO COM JUROS ${formataDinheiro(p.valor_cobrado)})` : ''
    const forma = `${(ROTULO_METODO[p.metodo] ?? p.metodo).toUpperCase()}${parc} ${formataDinheiro(p.valor)}${juros}`
    // parte que o cliente ainda vai pagar: sai com o vencimento
    if (p.pendente) return `A RECEBER VIA ${forma}${p.vencimento ? ` COM VENCIMENTO EM ${dataBR(p.vencimento)}` : ''}`
    return `PAGAMENTO VIA ${forma}`
  })
  const obs = os.dados_pagamento?.trim()
  if (!linhas.length) return [obs || (os.status_pagamento === 'pago' ? 'PAGO' : 'A COMBINAR')]
  // o texto livre vai junto só se disser algo além da forma de pagamento (ex.: a data do PIX)
  const resto = obs?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(SO_FORMA, '').replace(/[^a-z0-9]+/g, '')
  return resto ? [...linhas, obs!] : linhas
}

/** n pontos do PDF */
export const u = (n: number) => `calc(var(--u) * ${n})`
export const T13: CSSProperties = { fontSize: u(13) }
export const T9: CSSProperties = { fontSize: u(9) }
export const T8: CSSProperties = { fontSize: u(8) }
export const LINHA = `max(1px, ${u(1)}) solid #000`

export function Celula({ children, alinhar = 'center', medio = false, cab = false, dir = 5 }: {
  children: ReactNode; alinhar?: 'left' | 'center' | 'right'; medio?: boolean; cab?: boolean; dir?: number
}) {
  const Tag = cab ? 'th' : 'td'
  return (
    <Tag className={medio ? 'm' : undefined}
      style={{ ...T9, textAlign: alinhar, verticalAlign: 'top', fontWeight: medio ? 500 : 400,
        padding: cab ? `${u(7)} ${u(dir)} ${u(7)} ${u(5)}` : `${u(7)} ${u(dir)} ${u(3)} ${u(5)}`, whiteSpace: 'pre-wrap' }}>
      {children}
    </Tag>
  )
}

/** Logo × dados da empresa (topo da folha). */
export function CabecalhoEmpresa() {
  const e = EMISSOR_OS
  return (
    <header className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, height: u(105) }}>
      <div style={{ paddingTop: u(10) }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- logo fixo da SOS */}
        <img src={e.logo} alt="SOS Dedetizadora Desentupidora" style={{ width: u(95), height: u(95), display: 'block' }} />
      </div>
      <div>
        <p className="m" style={T13}>{e.razao}</p>
        <p style={T8}>{e.endereco}</p>
        <p style={T8}>Cnpj: {e.cnpj}</p>
        <p style={T8}>{e.telefones}</p>
        <p style={T8}>{e.email}</p>
        <p style={T8}>Site: {e.site}</p>
      </div>
    </header>
  )
}

/** Assinatura fixa da empresa, com a razão social embaixo. */
export function AssinaturaEmpresa() {
  const e = EMISSOR_OS
  return (
    <div style={{ width: u(150), marginLeft: u(58.82), textAlign: 'center' }}>
      <div style={{ height: u(70), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- assinatura fixa da empresa */}
        <img src={e.assinatura} alt={`Assinatura de ${e.razao}`} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
      </div>
      <div style={{ marginTop: u(9.5), borderTop: LINHA }} />
      <p className="m" style={{ ...T9, marginTop: u(4.5), marginLeft: u(-40), marginRight: u(-40), whiteSpace: 'nowrap' }}>{e.razao}</p>
    </div>
  )
}

export function DocumentoOS({ os, className = '', id }: { os: DocumentoOSDados; className?: string; id?: string }) {
  const c = os.cabecalho
  const responsavel = [os.responsavel.tecnico, os.responsavel.equipe].filter(Boolean).join(', ')
  const emissao = os.emitida_em ? dataHoraAssinatura(os.emitida_em).slice(0, 10) : dataBR(os.data_execucao)
  const ass = os.assinatura
  const garantia = textoGarantia(os.garantia, os.data_execucao)

  return (
    <div className={`os-folha mx-auto max-w-[820px] ${className}`}>
      <style href="documento-os" precedence="default">{CSS_DOCUMENTO}</style>
      <article id={id} className="documento-os shadow-[0_1px_3px_rgba(0,0,0,.12),0_10px_30px_-12px_rgba(0,0,0,.25)]"
        style={{ width: '100%', minHeight: u(841.89), padding: `${u(41)} ${u(31)} ${u(30)} ${u(30)}` }}>

        <CabecalhoEmpresa />

        <div style={{ marginTop: u(14), borderTop: LINHA }} />

        {/* ------------------------------------------------ cliente × nº da OS */}
        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(29.5) }}>
          <div>
            <p className="m" style={T9}>Cliente</p>
            <p className="m" style={T9}>{os.cliente.nome || '—'}</p>
            {os.cliente.telefone && <p style={T8}>{formataTelefone(os.cliente.telefone) || os.cliente.telefone}</p>}
            {os.cliente.endereco && <p style={T8}>{os.cliente.endereco}</p>}
            {os.cliente.cpf_cnpj && <p style={T8}>{rotuloDocumento(os.cliente.cpf_cnpj)}: {os.cliente.cpf_cnpj}</p>}

            <p className="m" style={{ ...T9, marginTop: u(10) }}>Fornecedor</p>
            <p className="m" style={T9}>{textoFornecedor(c.praca, c.praca_uf, c.praca_zona)}</p>
          </div>
          <div>
            <p className="m" style={T9}>Ordem de Serviço N°: {numeroOs(os.numero)}</p>
            <p style={T9}>Data de Emissão: {emissao}</p>
            {responsavel && <p style={T9}>Responsável: {responsavel}</p>}
            {os.responsavel.atendente && <p style={T9}>Atendente: {os.responsavel.atendente}</p>}
          </div>
        </section>

        {/* ------------------------------------------------ serviços */}
        <table style={{ width: '100%', marginTop: u(15) }}>
          <colgroup>
            <col style={{ width: u(277.28) }} /><col style={{ width: u(79) }} /><col style={{ width: u(89) }} /><col style={{ width: u(89) }} />
          </colgroup>
          <thead>
            <tr style={{ borderTop: LINHA, borderBottom: LINHA }}>
              <Celula cab medio alinhar="left">Descrição</Celula>
              <Celula cab medio>Quantidade</Celula>
              <Celula cab medio>Vlr. Unitário</Celula>
              <Celula cab medio>Total</Celula>
            </tr>
          </thead>
          <tbody>
            {os.itens.map((i, n) => (
              <tr key={n} className="dos-bloco">
                <Celula medio alinhar="left" dir={11}>{i.descricao}</Celula>
                <Celula>{QTD.format(i.quantidade)}</Celula>
                <Celula>{formataDinheiro(i.valor_unitario)}</Celula>
                <Celula>{formataDinheiro(i.total)}</Celula>
              </tr>
            ))}
          </tbody>
        </table>

        {/* ------------------------------------------------ pagamento × totais */}
        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(15) }}>
          <div>
            <p className="m" style={T9}>Dados de pagamento:</p>
            {textoPagamento(os).map((l, n) => <p key={n} style={{ ...T9, whiteSpace: 'pre-line' }}>{l}</p>)}
            {garantia && (
              <>
                <p className="m" style={{ ...T9, marginTop: u(8) }}>Garantia:</p>
                <p style={T9}>{garantia}</p>
              </>
            )}
          </div>
          <table style={{ width: '100%', marginTop: u(6), alignSelf: 'start' }}>
            <colgroup><col style={{ width: u(157.64) }} /><col /></colgroup>
            <tbody>
              {[
                ['SubTotal', formataDinheiro(os.subtotal)] as const,
                ...(os.desconto > 0 ? [['Desconto', `- ${formataDinheiro(os.desconto)}`] as const] : []),
                ['Total', formataDinheiro(os.total)] as const,
              ].map(([rotulo, valor]) => (
                <tr key={rotulo} style={{ borderBottom: LINHA }}>
                  <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(2)} ${u(4)} ${u(2)} 0` }}>{rotulo}</td>
                  <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(2)} ${u(14)} ${u(2)} 0`, whiteSpace: 'nowrap' }}>{valor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* ------------------------------------------------ assinaturas: empresa (sempre, como no PDF antigo) × cliente (se assinou) */}
        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(20) }}>
          <AssinaturaEmpresa />
          {ass && (
            <div style={{ width: u(150), marginLeft: u(58.82), textAlign: 'center' }}>
              <div style={{ height: u(70), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- data URL da assinatura */}
                {ass.png && <img src={ass.png} alt={`Assinatura de ${ass.assinado_nome}`} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />}
              </div>
              <div style={{ marginTop: u(9.5), borderTop: LINHA }} />
              <p className="m" style={{ ...T9, marginTop: u(4.5), marginLeft: u(-40), marginRight: u(-40), whiteSpace: 'nowrap' }}>{ass.assinado_nome}</p>
              {ass.assinado_documento && <p style={T8}>{rotuloDocumento(ass.assinado_documento)}: {ass.assinado_documento}</p>}
              <p style={{ ...T8, marginLeft: u(-40), marginRight: u(-40) }}>Assinado eletronicamente em {dataHoraAssinatura(ass.assinado_em)}</p>
            </div>
          )}
        </section>
      </article>
    </div>
  )
}
