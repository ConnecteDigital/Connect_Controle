import type { CSSProperties } from 'react'
import type { DocumentoOSDados } from '@/lib/db/os-virtual'
import { ROTULO_METODO } from '@/lib/db/ordens'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { dataBR } from '@/lib/domain/formato'
import { formataTelefone } from '@/lib/domain/telefone'

/* =====================================================================
   Documento da ordem de serviço (mesmo desenho da OS impressa do sistema
   antigo): cabeçalho da empresa, cliente × nº da OS, tabela de serviços,
   pagamento e totais, assinatura e rodapé.
   É documento: fundo branco e tinta escura mesmo no tema escuro.
   Sem 'use client' — serve para a página pública, a interna e a prévia.
   Estreito (celular) os itens viram blocos; largo/impressão vira tabela.
   ===================================================================== */

const CSS = `
@page { size: A4; margin: 10mm 12mm 12mm; }
.documento-os { -webkit-print-color-adjust: exact; print-color-adjust: exact; color-scheme: light; }
@media print {
  html, body { background: #fff !important; }
  .documento-os { box-shadow: none !important; border-radius: 0 !important; max-width: none !important; margin: 0 !important; }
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

function textoPagamento(os: DocumentoOSDados): string[] {
  if (os.dados_pagamento) return [os.dados_pagamento]
  const linhas = (os.pagamentos ?? []).filter((p) => p && p.valor > 0).map((p) => {
    const parc = p.parcelas && p.parcelas > 1 ? ` em ${p.parcelas}x` : ''
    return `${ROTULO_METODO[p.metodo] ?? p.metodo}${parc}: ${formataDinheiro(p.valor)}`
  })
  if (linhas.length) return linhas
  return [os.status_pagamento === 'pago' ? 'Pago' : 'Pagamento a combinar']
}

const ROTULO_STATUS: Record<DocumentoOSDados['status_pagamento'], { l: string; cor: string; fundo: string }> = {
  pago: { l: 'Pago', cor: '#15803d', fundo: '#e8f5ec' },
  parcial: { l: 'Pago em parte', cor: '#1d4ed8', fundo: '#e8effc' },
  pendente: { l: 'A pagar', cor: '#b45309', fundo: '#fdf1e3' },
}

function Rotulo({ children }: { children: React.ReactNode }) {
  return <span className="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#8f897f]">{children}</span>
}

export function DocumentoOS({ os, className = '', id }: { os: DocumentoOSDados; className?: string; id?: string }) {
  const c = os.cabecalho
  const acento = c.cor || '#f97316'
  const responsavel = [os.responsavel.tecnico, os.responsavel.equipe].filter(Boolean).join(', ')
  const contatoEmpresa = [c.telefones, c.email].filter(Boolean)
  const status = ROTULO_STATUS[os.status_pagamento] ?? ROTULO_STATUS.pendente
  const pagamento = textoPagamento(os)
  const ass = os.assinatura

  return (
    <article id={id} style={{ '--acento': acento } as CSSProperties}
      className={`documento-os @container mx-auto w-full max-w-[840px] overflow-hidden rounded-[22px] bg-white text-[#1d1b18] shadow-[0_1px_2px_rgba(20,16,10,.06),0_12px_32px_-12px_rgba(20,16,10,.18)] ${className}`}>
      <style href="documento-os" precedence="default">{CSS}</style>
      <div className="h-1.5 bg-[var(--acento)]" />

      <div className="px-5 pb-6 pt-5 @xl:px-9 @xl:pb-8 @xl:pt-7 print:px-0 print:pb-0 print:pt-5">
        {/* ------------------------------------------------ cabeçalho da empresa */}
        <header className="dos-bloco flex flex-col gap-4 @xl:flex-row @xl:items-start @xl:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-[21px] font-bold leading-tight tracking-[-0.02em] @xl:text-[24px]">{c.razao}</h1>
            {c.razao !== c.marca && <p className="mt-0.5 text-[12.5px] font-medium text-[#615c54]">{c.marca}</p>}
            <div className="mt-2 space-y-0.5 text-[11.5px] leading-snug text-[#615c54]">
              {c.cnpj && <p>CNPJ <span className="num">{c.cnpj}</span></p>}
              {c.endereco && <p>{c.endereco}</p>}
              {contatoEmpresa.length > 0 && <p className="num">{contatoEmpresa.join(' · ')}</p>}
              {c.site && <p>{c.site.replace(/^https?:\/\//, '')}</p>}
            </div>
          </div>
          <div className="flex shrink-0 items-end justify-between gap-4 rounded-2xl bg-[#f6f4f0] px-4 py-3 @xl:block @xl:min-w-[190px] @xl:text-right">
            <div>
              <Rotulo>Ordem de serviço</Rotulo>
              <p className="num font-display text-[26px] font-bold leading-none tracking-[-0.02em] @xl:mt-1">
                <span className="mr-1 text-[15px] font-semibold text-[#8f897f]">Nº</span>{numeroOs(os.numero)}
              </p>
            </div>
            <div className="text-right text-[11.5px] text-[#615c54] @xl:mt-2">
              <p>Emissão <span className="num font-medium text-[#1d1b18]">{os.emitida_em ? dataDoInstante(os.emitida_em) : dataBR(os.data_execucao)}</span></p>
            </div>
          </div>
        </header>

        {/* ------------------------------------------------ cliente × execução */}
        <section className="dos-bloco mt-5 grid gap-4 border-y border-[#ebe7e0] py-4 @xl:grid-cols-[minmax(0,1fr)_220px] @xl:gap-8">
          <div className="min-w-0">
            <Rotulo>Cliente</Rotulo>
            <p className="mt-1 text-[15px] font-semibold leading-snug">{os.cliente.nome || '—'}</p>
            <div className="mt-1 space-y-0.5 text-[12.5px] leading-snug text-[#4a463f]">
              {os.cliente.contato && os.cliente.contato !== os.cliente.nome && <p>A/C {os.cliente.contato}</p>}
              {os.cliente.telefone && <p className="num">{formataTelefone(os.cliente.telefone) || os.cliente.telefone}</p>}
              {os.cliente.endereco && <p>{os.cliente.endereco}{os.cliente.cep ? ` · CEP ${os.cliente.cep}` : ''}</p>}
              {os.cliente.cpf_cnpj && <p>CPF/CNPJ <span className="num">{os.cliente.cpf_cnpj}</span></p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 @xl:grid-cols-1 @xl:gap-3">
            <div>
              <Rotulo>Data do serviço</Rotulo>
              <p className="num mt-1 text-[13px] font-medium">{dataBR(os.data_execucao)}</p>
            </div>
            <div className="min-w-0">
              <Rotulo>Responsável</Rotulo>
              <p className="mt-1 text-[13px] font-medium leading-snug">{responsavel || '—'}</p>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ serviços */}
        <section className="mt-5">
          <div className="hidden grid-cols-[minmax(0,1fr)_64px_104px_108px] gap-3 border-b border-[#1d1b18] pb-2 @xl:grid">
            <Rotulo>Descrição</Rotulo>
            <span className="text-right"><Rotulo>Qtd.</Rotulo></span>
            <span className="text-right"><Rotulo>Vlr. unitário</Rotulo></span>
            <span className="text-right"><Rotulo>Total</Rotulo></span>
          </div>
          <div className="mb-1 @xl:hidden"><Rotulo>Serviços</Rotulo></div>
          <ul>
            {os.itens.length === 0 && <li className="py-3 text-[13px] text-[#8f897f]">Nenhum serviço lançado.</li>}
            {os.itens.map((i, n) => (
              <li key={n} className="dos-bloco grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-b border-[#ebe7e0] py-3 print:py-2.5 @xl:grid-cols-[minmax(0,1fr)_64px_104px_108px] @xl:items-baseline">
                <p className="col-span-2 whitespace-pre-line text-[13px] leading-relaxed @xl:col-span-1 print:leading-normal">{i.descricao}</p>
                <p className="num text-[12px] text-[#615c54] @xl:text-right @xl:text-[13px] @xl:text-[#1d1b18]">
                  {QTD.format(i.quantidade)} {i.unidade}
                  <span className="@xl:hidden"> × {formataDinheiro(i.valor_unitario)}</span>
                </p>
                <p className="num hidden text-right text-[13px] @xl:block">{formataDinheiro(i.valor_unitario)}</p>
                <p className="num text-right text-[13px] font-semibold">{formataDinheiro(i.total)}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* ------------------------------------------------ pagamento e totais */}
        <section className="dos-bloco mt-5 grid gap-5 @xl:grid-cols-[minmax(0,1fr)_260px] @xl:gap-8">
          <div className="order-2 min-w-0 @xl:order-1">
            <div className="flex items-center gap-2">
              <Rotulo>Dados de pagamento</Rotulo>
              <span className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold" style={{ color: status.cor, background: status.fundo }}>{status.l}</span>
            </div>
            <div className="mt-1.5 space-y-0.5 text-[12.5px] leading-snug text-[#4a463f]">
              {pagamento.map((l, n) => <p key={n} className="num whitespace-pre-line">{l}</p>)}
            </div>
            {os.garantia && (
              <>
                <div className="mt-3"><Rotulo>Garantia</Rotulo></div>
                <p className="mt-1 whitespace-pre-line text-[12.5px] leading-snug text-[#4a463f]">{os.garantia}</p>
              </>
            )}
          </div>
          <dl className="order-1 space-y-1.5 rounded-2xl bg-[#f6f4f0] px-4 py-3.5 @xl:order-2">
            <div className="flex items-baseline justify-between text-[12.5px] text-[#615c54]">
              <dt>Subtotal</dt><dd className="num">{formataDinheiro(os.subtotal)}</dd>
            </div>
            {os.desconto > 0 && (
              <div className="flex items-baseline justify-between text-[12.5px] text-[#615c54]">
                <dt>Desconto</dt><dd className="num">− {formataDinheiro(os.desconto)}</dd>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-[#e2ddd4] pt-2">
              <dt className="text-[13px] font-semibold">Total</dt>
              <dd className="num font-display text-[22px] font-bold tracking-[-0.02em]">{formataDinheiro(os.total)}</dd>
            </div>
          </dl>
        </section>

        {/* ------------------------------------------------ assinatura */}
        <section className="dos-bloco mt-8 @xl:mt-10 print:mt-6">
          <div className="mx-auto max-w-[360px] text-center">
            <div className="flex h-[96px] items-end justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- data URL da assinatura */}
              {ass?.png && <img src={ass.png} alt={`Assinatura de ${ass.assinado_nome}`} className="max-h-[96px] max-w-full object-contain" />}
            </div>
            <div className="border-t border-[#1d1b18]" />
            <p className="mt-1.5 text-[12.5px] font-semibold">{ass ? ass.assinado_nome : 'Assinatura do cliente'}</p>
            {ass?.assinado_documento && <p className="num text-[11.5px] text-[#615c54]">CPF/CNPJ {ass.assinado_documento}</p>}
            <p className="mt-0.5 text-[11px] leading-snug text-[#8f897f]">
              {ass
                ? <>Assinado eletronicamente em <span className="num">{dataHoraAssinatura(ass.assinado_em)}</span> (horário de Brasília)</>
                : 'Declaro que o serviço descrito foi realizado.'}
            </p>
          </div>
        </section>

        {/* ------------------------------------------------ rodapé */}
        <footer className="dos-bloco mt-8 print:mt-5 flex flex-col items-center gap-0.5 border-t border-[#ebe7e0] pt-3 text-center text-[10.5px] text-[#8f897f]">
          <p className="font-medium text-[#615c54]">{c.rodape || c.razao}</p>
          <p className="num">OS nº {numeroOs(os.numero)}{c.telefone_site ? ` · ${formataTelefone(c.telefone_site) || c.telefone_site}` : ''}</p>
        </footer>
      </div>
    </article>
  )
}
