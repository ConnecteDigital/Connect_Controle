import type { Orcamento } from '@/lib/db/orcamentos'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { textoFornecedor } from '@/lib/domain/emissor-os'
import { formataTelefone } from '@/lib/domain/telefone'
import {
  AssinaturaEmpresa, CabecalhoEmpresa, Celula, CSS_DOCUMENTO, LINHA, QTD, T13, T8, T9, dataHoraAssinatura, u,
} from './DocumentoOS'

/* =====================================================================
   Orçamento em PDF — mesma folha da ordem de serviço (logo, empresa,
   cliente, tabela, totais, assinatura), só que como ORÇAMENTO: validade,
   condições de pagamento e garantia proposta.
   ===================================================================== */

/** "ORC-000123" → "000123" */
export function numeroOrcamento(numero: string): string {
  return numero.replace(/^ORC-/i, '')
}

const dataBR = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '')

/** "90 dias" → "90 dias a contar da data do serviço"; texto livre sai como foi escrito. */
function garantiaProposta(g: string | null | undefined): string | null {
  const t = g?.trim()
  if (!t) return null
  return /^\d{1,4}\s*(dias?|m[eê]s(es)?|anos?)$/i.test(t) ? `${t} a contar da data do serviço` : t
}

function enderecoCliente(o: Orcamento): string {
  const rua = [o.logradouro, o.numero_endereco].filter(Boolean).join(', ')
  const cidade = [o.cidade, o.uf].filter(Boolean).join(' - ')
  const base = [[rua, o.bairro].filter(Boolean).join(' - '), cidade].filter(Boolean).join(', ')
  return o.complemento ? `${base} (${o.complemento})` : base
}

export function DocumentoOrcamento({ o, pracaNome, pracaUf, className = '' }: {
  o: Orcamento; pracaNome: string | null; pracaUf: string | null; className?: string
}) {
  const endereco = enderecoCliente(o)
  const garantia = garantiaProposta(o.garantia)
  const emissao = dataHoraAssinatura(o.created_at).slice(0, 10)

  return (
    <div className={`os-folha mx-auto max-w-[820px] ${className}`}>
      <style href="documento-os" precedence="default">{CSS_DOCUMENTO}</style>
      <article className="documento-os shadow-[0_1px_3px_rgba(0,0,0,.12),0_10px_30px_-12px_rgba(0,0,0,.25)]"
        style={{ width: '100%', minHeight: u(841.89), padding: `${u(41)} ${u(31)} ${u(30)} ${u(30)}` }}>

        <CabecalhoEmpresa />
        <div style={{ marginTop: u(14), borderTop: LINHA }} />

        <p className="m" style={{ ...T13, marginTop: u(16), textAlign: 'center', letterSpacing: '0.08em' }}>ORÇAMENTO</p>

        {/* ------------------------------------------------ cliente × nº do orçamento */}
        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(14) }}>
          <div>
            <p className="m" style={T9}>Cliente</p>
            <p className="m" style={T9}>{o.nome_contato || '—'}</p>
            {o.telefone && <p style={T8}>{formataTelefone(o.telefone) || o.telefone}</p>}
            {endereco && <p style={T8}>{endereco}</p>}

            <p className="m" style={{ ...T9, marginTop: u(10) }}>Fornecedor</p>
            <p className="m" style={T9}>{textoFornecedor(pracaNome, pracaUf)}</p>
          </div>
          <div>
            <p className="m" style={T9}>Orçamento N°: {numeroOrcamento(o.numero)}</p>
            <p style={T9}>Data de Emissão: {emissao}</p>
            {o.validade && <p style={T9}>Válido até: {dataBR(o.validade)}</p>}
            {o.tecnico_nome && <p style={T9}>{o.tecnico2_id ? 'Técnicos' : 'Técnico'}: {o.tecnico_nome}</p>}
            {o.criador_nome && <p style={T9}>Atendente: {o.criador_nome}</p>}
            {o.problema && <p style={{ ...T9, marginTop: u(8) }}><span className="m">Serviço solicitado:</span> {o.problema}</p>}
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
            {o.itens.map((i, n) => (
              <tr key={n} className="dos-bloco">
                <Celula medio alinhar="left" dir={11}>{i.descricao}</Celula>
                <Celula>{QTD.format(i.quantidade)}{i.unidade && i.unidade !== 'UN' ? ` ${i.unidade.toLowerCase()}` : ''}</Celula>
                <Celula>{formataDinheiro(i.valor_unitario)}</Celula>
                <Celula>{formataDinheiro(i.quantidade * i.valor_unitario)}</Celula>
              </tr>
            ))}
          </tbody>
        </table>

        {/* ------------------------------------------------ condições × totais */}
        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(15) }}>
          <div>
            <p className="m" style={T9}>Condições de pagamento:</p>
            <p style={{ ...T9, whiteSpace: 'pre-line' }}>{o.condicoes?.trim() || 'A combinar'}</p>
            {garantia && (<>
              <p className="m" style={{ ...T9, marginTop: u(8) }}>Garantia:</p>
              <p style={T9}>{garantia}</p>
            </>)}
            {o.observacoes?.trim() && (<>
              <p className="m" style={{ ...T9, marginTop: u(8) }}>Observações:</p>
              <p style={{ ...T9, whiteSpace: 'pre-line' }}>{o.observacoes.trim()}</p>
            </>)}
          </div>
          <table style={{ width: '100%', marginTop: u(6), alignSelf: 'start' }}>
            <colgroup><col style={{ width: u(157.64) }} /><col /></colgroup>
            <tbody>
              {[
                ['SubTotal', formataDinheiro(o.subtotal)] as const,
                ...(o.desconto > 0 ? [['Desconto', `- ${formataDinheiro(o.desconto)}`] as const] : []),
                ['Total', formataDinheiro(o.total)] as const,
              ].map(([rotulo, valor]) => (
                <tr key={rotulo} style={{ borderBottom: LINHA }}>
                  <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(2)} ${u(4)} ${u(2)} 0` }}>{rotulo}</td>
                  <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(2)} ${u(14)} ${u(2)} 0`, whiteSpace: 'nowrap' }}>{valor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {o.validade && (
          <p className="dos-bloco" style={{ ...T8, marginTop: u(18) }}>
            Este orçamento é válido até {dataBR(o.validade)}. Os valores podem mudar se, na visita, o serviço necessário for diferente do descrito.
          </p>
        )}

        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(20) }}>
          <AssinaturaEmpresa />
        </section>
      </article>
    </div>
  )
}
