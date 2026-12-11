import { Ban, CircleCheck, FileX2 } from 'lucide-react'
import type { TermoPublico } from '@/lib/db/multas'
import { DocumentoTermoMulta } from '@/components/os/DocumentoTermoMulta'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { formataPlaca } from '@/lib/domain/multas'
import { dataHoraAssinatura } from '@/components/os/DocumentoOS'
import { BotaoPdf } from '../../[token]/FormAssinatura'
import { FormTermo } from './FormTermo'

export function TelaTermo({ token, termo }: { token: string; termo: TermoPublico | null }) {
  if (!termo) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg px-4 py-10">
        <div className="w-full max-w-[420px] rounded-[26px] bg-surface p-7 text-center shadow-sombra">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-chip text-soft"><FileX2 size={22} /></span>
          <h1 className="mt-4 font-display text-[22px] font-bold tracking-[-0.02em]">Link inválido</h1>
          <p className="mt-1.5 text-[13.5px] leading-snug text-soft">Não encontramos este termo. Confira se o link está completo ou peça um novo para a empresa.</p>
        </div>
      </main>
    )
  }

  const ass = termo.assinatura
  const cancelado = termo.status === 'cancelado'
  return (
    <main className="min-h-dvh bg-bg px-4 pb-10 pt-5 sm:px-6 sm:pt-8 print:bg-white print:p-0">
      <div className="mx-auto mb-4 w-full max-w-[840px] print:hidden">
        {cancelado ? (
          <div className="flex items-start gap-3 rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-chip text-soft"><Ban size={20} /></span>
            <div className="min-w-0">
              <h1 className="font-display text-[20px] font-bold leading-tight tracking-[-0.02em]">Termo cancelado</h1>
              <p className="mt-1 text-[13px] leading-snug text-soft">A empresa cancelou este termo. Não é preciso assinar nada. Se tiver dúvida, fale com a empresa.</p>
            </div>
          </div>
        ) : ass ? (
          <div className="flex flex-col gap-4 rounded-[26px] bg-surface p-5 shadow-sombra sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--positive)_14%,transparent)] text-positive">
                <CircleCheck size={22} />
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-[20px] font-bold leading-tight tracking-[-0.02em]">Termo assinado</h1>
                <p className="mt-1 text-[13px] leading-snug text-soft">
                  Assinado em <span className="num font-medium text-fg">{dataHoraAssinatura(ass.assinado_em)}</span> por {ass.assinado_nome}.
                </p>
              </div>
            </div>
            <BotaoPdf className="h-11 w-full px-5 text-[14.5px] sm:w-auto" />
          </div>
        ) : (
          <div className="px-1">
            <p className="text-[12.5px] font-medium text-soft">Desentupidora e Dedetizadora Service</p>
            <h1 className="mt-0.5 font-display text-[26px] font-bold leading-tight tracking-[-0.025em] sm:text-[30px]">Confira e assine o termo da multa</h1>
            <p className="mt-1 text-[13.5px] leading-snug text-soft">Leia o documento todo. No final da página você assina com o dedo.</p>
          </div>
        )}
      </div>

      {!ass && !cancelado && <Resumo termo={termo} />}

      <DocumentoTermoMulta termo={termo} />

      {!ass && !cancelado && <FormTermo token={token} temCpf={termo.tecnico.tem_cpf} nomeCadastro={termo.tecnico.nome} />}
    </main>
  )
}

const ddmmaa = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`

/** O que está sendo assinado, em letra legível (no celular a folha A4 fica pequena). */
function Resumo({ termo }: { termo: TermoPublico }) {
  return (
    <section className="mx-auto mb-4 w-full max-w-[840px] rounded-[26px] bg-surface p-5 shadow-sombra sm:hidden print:hidden">
      <p className="font-display text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Resumo</p>
      <div className="mt-2 flex flex-col divide-y divide-line">
        {termo.itens.map((i, k) => (
          <div key={k} className="flex items-start justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="block text-[14px] font-medium leading-snug">{i.infracao}</span>
              <span className="block text-[12.5px] text-soft"><span className="num">{ddmmaa(i.data)}{i.hora ? ` ${i.hora}` : ''}</span> · <span className="num">{formataPlaca(i.placa)}</span></span>
              <span className="block text-[12px] text-faint">
                multa {formataDinheiro(i.valor_multa)}{i.valor_nao_indicacao > 0 ? ` + não indicação ${formataDinheiro(i.valor_nao_indicacao)}` : ''}{i.outras_taxas > 0 ? ` + taxas ${formataDinheiro(i.outras_taxas)}` : ''}
              </span>
            </span>
            <span className="num shrink-0 text-[14px] font-semibold">{formataDinheiro(i.total)}</span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex items-baseline justify-between border-t border-line-strong pt-3">
        <span className="text-[13px] text-soft">Total a descontar</span>
        <span className="num font-display text-[24px] font-bold tracking-[-0.02em]">{formataDinheiro(termo.total)}</span>
      </div>
      <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-[13px] leading-snug text-soft">
        <li>Você escolheu não se indicar como condutor, por isso a locadora cobrou também a multa por não indicação.</li>
        <li>O valor é o reembolso do que a empresa pagou, não é punição.</li>
        <li>O desconto é à vista, nas suas comissões do próximo pagamento.</li>
      </ul>
      <p className="mt-3 text-[12px] text-faint">O documento completo está logo abaixo. Dá pra ampliar com dois dedos.</p>
    </section>
  )
}
