import '@fontsource/roboto/400.css'
import '@fontsource/roboto/500.css'
import type { CSSProperties } from 'react'
import type { EventoTermo, TermoPublico } from '@/lib/db/multas'
import { formataPlaca } from '@/lib/domain/multas'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { textoFornecedor } from '@/lib/domain/emissor-os'
import { AssinaturaEmpresa, CabecalhoEmpresa, Celula, CSS_DOCUMENTO, dataHoraAssinatura, LINHA, T13, T8, T9, u } from './DocumentoOS'

/* =====================================================================
   Recibo e termo de autorização de desconto (multa de trânsito com não
   indicação de condutor). Mesmo papel da OS (A4, Roboto, medidas em
   pontos do PDF), com o laranja da marca nos destaques.
   ===================================================================== */

const LARANJA = '#F97316'
const LINHA_LARANJA = `max(2px, ${u(2)}) solid ${LARANJA}`

const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
export const numeroTermo = (n: number) => String(n).padStart(5, '0')

const ROTULO_EVENTO: Record<EventoTermo['evento'], string> = {
  criado: 'Termo gerado',
  enviado: 'Link enviado ao colaborador',
  aberto: 'Link aberto',
  assinado: 'Assinado eletronicamente',
  descontado: 'Desconto realizado',
  cancelado: 'Termo cancelado',
}

/** "Mozilla/5.0 (Linux; Android 14; SM-A546E) …" → "Android 14 · Chrome" (só para leitura humana) */
export function resumoDispositivo(ua: string | null | undefined): string | null {
  if (!ua) return null
  const so = ua.match(/Android [\d.]+/)?.[0] ?? (/iPhone|iPad/.test(ua) ? `iOS ${ua.match(/OS (\d+)[_\d]*/)?.[1] ?? ''}`.trim() : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : null)
  const nav = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /EdgA?\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : null
  return [so, nav].filter(Boolean).join(' · ') || ua.slice(0, 60)
}

function descricaoItem(i: TermoPublico['itens'][number]): string {
  const quando = `${dataBR(i.data)}${i.hora ? ` ${i.hora}` : ''}`
  const onde = i.local ? ` - ${i.local}` : ''
  const auto = i.auto ? ` (Auto nº ${i.auto})` : ''
  return `Desconto em folha: referente a multa do dia ${quando}${onde}. Infração: ${i.infracao}${auto}. Placa ${formataPlaca(i.placa)}${i.modelo ? ` (${i.modelo})` : ''}.`
}

function composicao(i: TermoPublico['itens'][number]): string[] {
  const l = [`1ª via - multa da infração: ${formataDinheiro(i.valor_multa)}`]
  if (i.valor_nao_indicacao > 0) l.push(`2ª via - multa por não indicação de condutor: ${formataDinheiro(i.valor_nao_indicacao)}`)
  if (i.outras_taxas > 0) l.push(`Taxas cobradas pela locadora: ${formataDinheiro(i.outras_taxas)}`)
  return l
}

const P: CSSProperties = { ...T9, textAlign: 'justify', marginTop: u(4) }

export function DocumentoTermoMulta({ termo, className = '' }: { termo: TermoPublico; className?: string }) {
  const ass = termo.assinatura
  const nome = ass?.assinado_nome || termo.tecnico.nome
  const cpf = ass?.assinado_cpf ?? termo.tecnico.cpf
  const cpfTexto = cpf ? `inscrito(a) no CPF sob o nº ${cpf}` : 'com CPF informado na assinatura eletrônica'
  const base = [termo.praca.nome, termo.praca.uf].filter(Boolean).join('/')
  const total = formataDinheiro(termo.total)
  const varias = termo.itens.length > 1
  const placas = [...new Set(termo.itens.map((i) => formataPlaca(i.placa)))].join(', ')

  return (
    <div className={`os-folha mx-auto max-w-[820px] ${className}`}>
      <style href="documento-os" precedence="default">{CSS_DOCUMENTO}</style>
      <article className="documento-os shadow-[0_1px_3px_rgba(0,0,0,.12),0_10px_30px_-12px_rgba(0,0,0,.25)]"
        style={{ width: '100%', minHeight: u(841.89), padding: `${u(41)} ${u(31)} ${u(30)} ${u(30)}` }}>

        <CabecalhoEmpresa />
        <div style={{ marginTop: u(14), borderTop: LINHA_LARANJA }} />

        {/* ------------------------------------------------ colaborador × nº */}
        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(22) }}>
          <div>
            <p className="m" style={T9}>Colaborador</p>
            <p className="m" style={T9}>{termo.tecnico.nome}</p>
            {cpf && <p style={T8}>Cpf: {cpf}</p>}
            {base && <p style={T8}>Base: {base}</p>}

            <p className="m" style={{ ...T9, marginTop: u(10) }}>Fornecedor</p>
            <p className="m" style={T9}>{textoFornecedor(termo.praca.nome, termo.praca.uf)}</p>
          </div>
          <div>
            <p className="m" style={{ ...T13, color: LARANJA }}>Recibo Nº {numeroTermo(termo.numero)}</p>
            <p style={T9}>Data: {dataHoraAssinatura(termo.emitido_em).slice(0, 10)}</p>
            <p style={T9}>Referente: desconto de multa de trânsito</p>
            {placas && <p style={T9}>Placa{placas.includes(',') ? 's' : ''}: {placas}</p>}
          </div>
        </section>

        {/* ------------------------------------------------ multas */}
        <table style={{ width: '100%', marginTop: u(15) }}>
          <colgroup>
            <col style={{ width: u(277.28) }} /><col style={{ width: u(79) }} /><col style={{ width: u(89) }} /><col style={{ width: u(89) }} />
          </colgroup>
          <thead>
            <tr style={{ background: '#111', color: '#fff', WebkitPrintColorAdjust: 'exact' }}>
              <Celula cab medio alinhar="left">Descrição</Celula>
              <Celula cab medio>Quantidade</Celula>
              <Celula cab medio>Vlr. Unitário</Celula>
              <Celula cab medio>Total</Celula>
            </tr>
          </thead>
          <tbody>
            {termo.itens.map((i, k) => (
              <tr key={k} className="dos-bloco" style={{ borderBottom: LINHA }}>
                <td style={{ ...T9, verticalAlign: 'top', padding: `${u(7)} ${u(11)} ${u(6)} ${u(5)}` }}>
                  <p className="m">{descricaoItem(i)}</p>
                  {composicao(i).map((c) => <p key={c} style={{ ...T8, marginTop: u(2) }}>{c}</p>)}
                </td>
                <Celula>1</Celula>
                <Celula>{formataDinheiro(i.total)}</Celula>
                <Celula>{formataDinheiro(i.total)}</Celula>
              </tr>
            ))}
          </tbody>
        </table>

        {/* ------------------------------------------------ observações × totais */}
        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(12) }}>
          <div>
            <p className="m" style={T9}>Observações:</p>
            <p style={T9}>Valor cobrado pela locadora do veículo, em pagamento único (à vista).</p>
          </div>
          <table style={{ width: '100%', alignSelf: 'start' }}>
            <colgroup><col style={{ width: u(157.64) }} /><col /></colgroup>
            <tbody>
              <tr style={{ borderBottom: LINHA }}>
                <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(2)} ${u(4)} ${u(2)} 0` }}>SubTotal</td>
                <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(2)} ${u(14)} ${u(2)} 0`, whiteSpace: 'nowrap' }}>{total}</td>
              </tr>
              <tr>
                <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(4)} ${u(4)} ${u(4)} 0` }}>Total</td>
                <td className="m" style={{ ...T9, textAlign: 'right', padding: `${u(4)} ${u(14)} ${u(4)} ${u(6)}`, whiteSpace: 'nowrap', background: LARANJA, color: '#111' }}>{total}</td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* ------------------------------------------------ declaração */}
        <section className="dos-bloco" style={{ marginTop: u(18), paddingTop: u(8), borderTop: LINHA_LARANJA }}>
          <p className="m" style={T9}>DECLARAÇÃO E AUTORIZAÇÃO DE DESCONTO</p>
          <p style={P}>
            Eu, <span className="m">{nome}</span>, {cpfTexto}, colaborador(a) da empresa {base ? `na base ${base}` : ''}, declaro que:
          </p>
          <p style={P}>
            1. Fui informado(a) pela empresa {varias ? 'das multas de trânsito descritas' : 'da multa de trânsito descrita'} acima, registrada{varias ? 's' : ''} no
            veículo locado da frota que estava sob minha responsabilidade na data e no horário indicados.
          </p>
          <p style={P}>
            2. Tive a opção de me indicar como condutor(a) responsável pela infração e escolhi não fazer a indicação. Por isso, a locadora
            cobrou da empresa, além do valor da multa, a multa por não indicação de condutor (art. 257, § 8º, do Código de Trânsito Brasileiro),
            conforme os valores detalhados acima.
          </p>
          <p style={P}>
            3. Reconheço como devido o valor total de <span className="m">{total}</span>, que corresponde ao reembolso do valor efetivamente
            cobrado da empresa, e não a uma punição.
          </p>
          <p style={P}>
            4. Autorizo, de forma livre e expressa, o desconto integral desse valor, em parcela única (à vista), das minhas comissões e
            demais valores a receber no próximo pagamento feito pela empresa (art. 462, § 1º, da CLT). Se o valor a receber nesse pagamento
            for menor que o desconto, o saldo será descontado no pagamento seguinte.
          </p>
          <p style={P}>
            5. Li este documento por completo e concordo com ele. A assinatura eletrônica abaixo, feita por mim no meu celular com meu nome
            completo e CPF, vale como minha assinatura (MP 2.200-2/2001, art. 10, § 2º).
          </p>
        </section>

        {/* ------------------------------------------------ assinaturas */}
        <section className="dos-bloco" style={{ display: 'grid', gridTemplateColumns: `${u(267.64)} 1fr`, marginTop: u(16) }}>
          <AssinaturaEmpresa />
          <div style={{ width: u(150), marginLeft: u(58.82), textAlign: 'center' }}>
            <div style={{ height: u(70), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- data URL da assinatura */}
              {ass?.png && <img src={ass.png} alt={`Assinatura de ${ass.assinado_nome}`} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />}
            </div>
            <div style={{ marginTop: u(9.5), borderTop: LINHA }} />
            <p className="m" style={{ ...T9, marginTop: u(4.5), marginLeft: u(-40), marginRight: u(-40), whiteSpace: 'nowrap' }}>{ass ? ass.assinado_nome : 'Assinatura do Colaborador'}</p>
            {ass?.assinado_cpf && <p style={T8}>Cpf: {ass.assinado_cpf}</p>}
            {ass && <p style={{ ...T8, marginLeft: u(-40), marginRight: u(-40) }}>Assinado eletronicamente em {dataHoraAssinatura(ass.assinado_em)}</p>}
          </div>
        </section>

        {termo.status === 'cancelado' && (
          <p className="m" style={{ ...T13, marginTop: u(14), textAlign: 'center', color: '#b91c1c' }}>TERMO CANCELADO PELA EMPRESA</p>
        )}

        {/* ------------------------------------------------ trilha de auditoria */}
        {termo.eventos.length > 0 && (
          <section className="dos-bloco" style={{ marginTop: u(18), paddingTop: u(6), borderTop: LINHA }}>
            <p className="m" style={T8}>Registro da assinatura eletrônica (trilha de auditoria)</p>
            <table style={{ width: '100%', marginTop: u(3) }}>
              <colgroup><col style={{ width: u(95) }} /><col style={{ width: u(150) }} /><col /></colgroup>
              <tbody>
                {termo.eventos.map((e, k) => (
                  <tr key={k}>
                    <td style={{ ...T8, padding: `${u(1.5)} 0`, verticalAlign: 'top' }}>{dataHoraAssinatura(e.quando).replace(' às ', ' ')}</td>
                    <td style={{ ...T8, padding: `${u(1.5)} 0`, verticalAlign: 'top' }}>{ROTULO_EVENTO[e.evento]}</td>
                    <td style={{ ...T8, padding: `${u(1.5)} 0`, verticalAlign: 'top' }}>
                      {[e.evento === 'assinado' ? null : e.autor && `por ${e.autor}`, e.ip && `IP ${e.ip}`, resumoDispositivo(e.dispositivo)].filter(Boolean).join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {ass?.hash && (
              <p style={{ ...T8, marginTop: u(4), wordBreak: 'break-all' }}>
                Código de verificação do documento (SHA-256): {ass.hash}
              </p>
            )}
          </section>
        )}
      </article>
    </div>
  )
}
