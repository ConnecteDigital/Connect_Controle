import { CircleCheck, FileX2 } from 'lucide-react'
import type { DocumentoOSDados } from '@/lib/db/os-virtual'
import { DocumentoOS, dataHoraAssinatura } from '@/components/os/DocumentoOS'
import { BotaoPdf, FormAssinatura } from './FormAssinatura'

/** Apresentação (a prévia usa com dados fictícios). */
export function TelaAssinar({ token, os, acao }: { token: string; os: DocumentoOSDados | null; acao?: Parameters<typeof FormAssinatura>[0]['acao'] }) {
  if (!os) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg px-4 py-10">
        <div className="w-full max-w-[420px] rounded-[26px] bg-surface p-7 text-center shadow-sombra">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-chip text-soft"><FileX2 size={22} /></span>
          <h1 className="mt-4 font-display text-[22px] font-bold tracking-[-0.02em]">Link inválido</h1>
          <p className="mt-1.5 text-[13.5px] leading-snug text-soft">Não encontramos esta ordem de serviço. Confira se o link está completo ou peça um novo para a empresa.</p>
        </div>
      </main>
    )
  }

  const ass = os.assinatura
  return (
    <main className="min-h-dvh bg-bg px-4 pb-10 pt-5 sm:px-6 sm:pt-8 print:bg-white print:p-0">
      <div className="mx-auto mb-4 w-full max-w-[840px] print:hidden">
        {ass ? (
          <div className="flex flex-col gap-4 rounded-[26px] bg-surface p-5 shadow-sombra sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--positive)_14%,transparent)] text-positive">
                <CircleCheck size={22} />
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-[20px] font-bold leading-tight tracking-[-0.02em]">Ordem de serviço assinada</h1>
                <p className="mt-1 text-[13px] leading-snug text-soft">
                  Assinado em <span className="num font-medium text-fg">{dataHoraAssinatura(ass.assinado_em)}</span> por {ass.assinado_nome}.
                </p>
              </div>
            </div>
            <BotaoPdf className="h-11 w-full px-5 text-[14.5px] sm:w-auto" />
          </div>
        ) : (
          <div className="px-1">
            <p className="text-[12.5px] font-medium text-soft">{os.cabecalho.marca}</p>
            <h1 className="mt-0.5 font-display text-[26px] font-bold leading-tight tracking-[-0.025em] sm:text-[30px]">Confira e assine sua ordem de serviço</h1>
          </div>
        )}
      </div>

      <DocumentoOS os={os} />

      {!ass && <FormAssinatura token={token} acao={acao} />}
    </main>
  )
}
