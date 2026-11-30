import type { DocumentoOSDados } from '@/lib/db/os-virtual'
import { ROTULO_METODO } from '@/lib/db/ordens'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { dataBR } from '@/lib/domain/formato'
import { formataTelefone } from '@/lib/domain/telefone'

/* =====================================================================
   Documento da ordem de serviço — cópia fiel do PDF que a empresa já
   usa (Ordem de Serviço Nº 000843): logo à esquerda e dados da empresa à
   direita, linha, Cliente × Nº da OS, Fornecedor, tabela Descrição /
   Quantidade / Vlr. Unitário / Total, Dados de pagamento × SubTotal/Total
   e a assinatura sobre a linha.
   Papel branco e tinta preta sempre (mesmo no tema escuro).
   Sem 'use client' — serve para a página pública, a interna e a prévia.
   ===================================================================== */

const CSS = `
@page { size: A4; margin: 12mm 14mm; }
.documento-os { -webkit-print-color-adjust: exact; print-color-adjust: exact; color-scheme: light;
  font-family: Roboto, "Helvetica Neue", Arial, sans-serif; letter-spacing: normal; }
.documento-os * { letter-spacing: normal; }
.documento-os .dos-num { font-variant-numeric: tabular-nums; }
@media print {
  html, body { background: #fff !important; }
  .documento-os { box-shadow: none !important; max-width: none !important; margin: 0 !important; padding: 0 !important; }
  .documento-os .dos-bloco { break-inside: avoid; }
}
`

const QTD = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const DATA_HORA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

/** "2026-11-30T17:32:10Z" → "30/11/2026 às 14:32" (horário de Brasília) */
export function dataHoraAssinatura(iso: string): string {
  const p = Object.fromEntries(DATA_HORA.formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `${p.day}/${p.month}/${p.year} às ${p.hour}:${p.minute}`
}

/** Data (dd/mm/aaaa) de um timestamp, no horário de Brasília. */
function dataDoInstante(iso: string): string {
  return dataHoraAssinatura(iso).slice(0, 10)
}

/** "OS-000843" → "000843" */
export function numeroOs(numero: string): string {
  return numero.replace(/^OS-/i, '')
}

/** "Cpf" para 11 dígitos, "Cnpj" para o resto — como no PDF. */
function rotuloDocumento(doc: string): string {
  return doc.replace(/\D/g, '').length === 11 ? 'Cpf' : 'Cnpj'
}

function textoPagamento(os: DocumentoOSDados): string[] {
  if (os.dados_pagamento) return [os.dados_pagamento]
  const linhas = (os.pagamentos ?? []).filter((p) => p && p.valor > 0).map((p) => {
    const parc = p.parcelas && p.parcelas > 1 ? ` em ${p.parcelas}x` : ''
    return `${(ROTULO_METODO[p.metodo] ?? p.metodo).toUpperCase()}${parc} ${formataDinheiro(p.valor)}`
  })
  if (linhas.length) return linhas
  return [os.status_pagamento === 'pago' ? 'PAGO' : 'A COMBINAR']
}

function tel(t: string | null | undefined): string {
  if (!t) return ''
  return t.split(/\s*[,;/]\s*/).map((x) => formataTelefone(x) || x).join(', ')
}

export function DocumentoOS({ os, className = '', id }: { os: DocumentoOSDados; className?: string; id?: string }) {
  const c = os.cabecalho
  const responsavel = [os.responsavel.tecnico, os.responsavel.equipe].filter(Boolean).join(', ')
  const pagamento = textoPagamento(os)
  const ass = os.assinatura
  const emissao = os.emitida_em ? dataDoInstante(os.emitida_em) : dataBR(os.data_execucao)
  const fornecedor = [
    c.praca ? `FILIAL - ${c.praca.toUpperCase()}` : null,
    c.marca && c.marca !== c.razao ? c.marca : null,
  ].filter(Boolean).join(' - ')
  const enderecoCliente = [os.cliente.endereco, os.cliente.cep ? `CEP ${os.cliente.cep}` : null].filter(Boolean).join(' - ')

  return (
    <article id={id}
      className={`documento-os @container mx-auto w-full max-w-[800px] bg-white px-5 py-7 text-[12px] leading-[1.3] text-black shadow-[0_1px_3px_rgba(0,0,0,.12),0_10px_30px_-12px_rgba(0,0,0,.25)] @[560px]:px-10 @[560px]:py-10 ${className}`}>
      <style href="documento-os" precedence="default">{CSS}</style>

      {/* ------------------------------------------------ logo × empresa */}
      <header className="dos-bloco flex flex-col gap-4 @[560px]:flex-row @[560px]:items-center @[560px]:justify-between">
        <div className="flex w-[150px] shrink-0 items-center justify-start @[560px]:min-h-[130px]">
          {c.logo_url
            // eslint-disable-next-line @next/next/no-img-element -- logo da marca (arquivo público ou URL cadastrada)
            ? <img src={c.logo_url} alt={c.marca} className="max-h-[130px] w-auto max-w-[150px] object-contain" />
            : <span className="text-[20px] font-bold leading-tight" style={{ color: c.cor || '#000' }}>{c.marca}</span>}
        </div>
        <div className="min-w-0 @[560px]:w-[300px] @[560px]:self-start">
          <p className="text-[15px] font-semibold leading-tight">{c.razao}</p>
          <div className="mt-1 text-[10.5px] leading-[1.35]">
            {c.endereco && <p>{c.endereco}</p>}
            {c.cnpj && <p className="dos-num">Cnpj: {c.cnpj}</p>}
            {c.telefones && <p className="dos-num">{tel(c.telefones)}</p>}
            {c.email && <p>{c.email}</p>}
            {c.site && <p>Site: {c.site.replace(/^https?:\/\//, '')}</p>}
          </div>
        </div>
      </header>

      <hr className="mt-6 border-0 border-t border-black @[560px]:mt-8" />

      {/* ------------------------------------------------ cliente × nº da OS */}
      <section className="dos-bloco mt-6 grid gap-4 @[560px]:mt-8 @[560px]:grid-cols-[minmax(0,1fr)_300px] @[560px]:gap-6">
        <div className="min-w-0">
          <p className="text-[11.5px]">Cliente</p>
          <p className="text-[11.5px]">{os.cliente.nome || '—'}</p>
          <div className="text-[10.5px] leading-[1.35]">
            {os.cliente.contato && os.cliente.contato !== os.cliente.nome && <p>A/C {os.cliente.contato}</p>}
            {os.cliente.telefone && <p className="dos-num">{formataTelefone(os.cliente.telefone) || os.cliente.telefone}</p>}
            {enderecoCliente && <p>{enderecoCliente}</p>}
            {os.cliente.cpf_cnpj && <p className="dos-num">{rotuloDocumento(os.cliente.cpf_cnpj)}: {os.cliente.cpf_cnpj}</p>}
          </div>
        </div>
        <div className="min-w-0 text-[11.5px]">
          <p className="dos-num font-semibold">Ordem de Serviço N°: {numeroOs(os.numero)}</p>
          <p className="dos-num">Data de Emissão: {emissao}</p>
          {responsavel && <p>Responsável: {responsavel}</p>}
          {os.responsavel.atendente && <p>Atendente: {os.responsavel.atendente}</p>}
        </div>
      </section>

      {fornecedor && (
        <section className="dos-bloco mt-4 text-[11.5px]">
          <p>Fornecedor</p>
          <p>{fornecedor}</p>
        </section>
      )}

      {/* ------------------------------------------------ serviços */}
      <table className="mt-5 w-full border-collapse text-[11.5px]">
        <thead>
          <tr className="border-y border-black">
            <th className="py-2.5 pl-1.5 pr-2 text-left font-normal">Descrição</th>
            <th className="w-[13%] px-1 py-2.5 text-center font-normal">Quantidade</th>
            <th className="w-[18%] px-1 py-2.5 text-center font-normal">Vlr. Unitário</th>
            <th className="w-[16%] px-1 py-2.5 text-center font-normal">Total</th>
          </tr>
        </thead>
        <tbody>
          {os.itens.length === 0 && (
            <tr><td colSpan={4} className="pl-1.5 pt-3 text-[#555]">Nenhum serviço lançado.</td></tr>
          )}
          {os.itens.map((i, n) => (
            <tr key={n} className="dos-bloco align-top">
              <td className="whitespace-pre-line pb-2 pl-1.5 pr-3 pt-3 font-medium">{i.descricao}</td>
              <td className="dos-num px-1 pt-3 text-center">{QTD.format(i.quantidade)}{i.unidade && i.unidade.toLowerCase() !== 'un' ? ` ${i.unidade}` : ''}</td>
              <td className="dos-num whitespace-nowrap px-1 pt-3 text-center">{formataDinheiro(i.valor_unitario)}</td>
              <td className="dos-num whitespace-nowrap px-1 pt-3 text-center">{formataDinheiro(i.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* ------------------------------------------------ pagamento × totais */}
      <section className="dos-bloco mt-3 grid gap-4 @[560px]:grid-cols-[minmax(0,1fr)_300px] @[560px]:gap-6">
        <div className="min-w-0 text-[11px]">
          <p>Dados de pagamento:</p>
          {pagamento.map((l, n) => <p key={n} className="dos-num whitespace-pre-line">{l}</p>)}
          {os.garantia && (
            <>
              <p className="mt-2">Garantia:</p>
              <p className="whitespace-pre-line">{os.garantia}</p>
            </>
          )}
        </div>
        <table className="w-full border-collapse self-start text-[11.5px]">
          <tbody>
            <tr className="border-b border-black">
              <td className="py-1 pr-3 text-right">SubTotal</td>
              <td className="dos-num w-[46%] whitespace-nowrap py-1 text-center">{formataDinheiro(os.subtotal)}</td>
            </tr>
            {os.desconto > 0 && (
              <tr className="border-b border-black">
                <td className="py-1 pr-3 text-right">Desconto</td>
                <td className="dos-num whitespace-nowrap py-1 text-center">- {formataDinheiro(os.desconto)}</td>
              </tr>
            )}
            <tr className="border-b border-black">
              <td className="py-1 pr-3 text-right">Total</td>
              <td className="dos-num whitespace-nowrap py-1 text-center font-semibold">{formataDinheiro(os.total)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* ------------------------------------------------ assinatura */}
      <section className="dos-bloco mt-8 w-full max-w-[260px] text-center @[560px]:ml-[8%]">
        <div className="flex h-[80px] items-end justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL da assinatura */}
          {ass?.png && <img src={ass.png} alt={`Assinatura de ${ass.assinado_nome}`} className="max-h-[80px] max-w-full object-contain" />}
        </div>
        <div className="mt-1 border-t border-black" />
        <p className="mt-1.5 text-[11px]">{ass ? ass.assinado_nome : 'Assinatura do cliente'}</p>
        {ass?.assinado_documento && (
          <p className="dos-num text-[9.5px] text-[#444]">{rotuloDocumento(ass.assinado_documento)}: {ass.assinado_documento}</p>
        )}
        {ass && (
          <p className="dos-num text-[9.5px] text-[#444]">Assinado eletronicamente em {dataHoraAssinatura(ass.assinado_em)}</p>
        )}
      </section>
    </article>
  )
}
