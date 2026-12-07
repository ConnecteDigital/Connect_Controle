import { hojeSP } from '@/lib/domain/periodo'
import { ESQUEMA_OS, instrucaoOS, type ContextoOS } from '@/lib/domain/ia-os'
import { chamarGemini, entradaDoForm, exigeIA, respostaErro } from '@/lib/gemini'

/** Preencher a OS com IA: áudio/mensagem do técnico → serviços, valores e pagamento. Não grava nada. */
export const maxDuration = 60

const txt = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const nomes = (v: unknown, max: number) => (Array.isArray(v) ? v.map((x) => txt(x, 80)).filter((x): x is string => !!x).slice(0, max) : [])

function contextoDe(bruto: FormDataEntryValue | null): ContextoOS | null {
  if (typeof bruto !== 'string') return null
  try {
    const c = JSON.parse(bruto)
    return {
      servicos: (Array.isArray(c.servicos) ? c.servicos : []).slice(0, 60)
        .map((x: { nome?: unknown; campos?: unknown }) => ({ nome: txt(x?.nome, 80) ?? '', campos: nomes(x?.campos, 5) }))
        .filter((x: { nome: string }) => x.nome),
      tecnicos: nomes(c.tecnicos, 80),
      equipamentos: nomes(c.equipamentos, 20),
      problema: txt(c.problema, 200),
      cliente: txt(c.cliente, 120),
      dataPrevista: txt(c.dataPrevista, 10),
    }
  } catch {
    return null
  }
}

export async function POST(req: Request) {
  const bloqueio = await exigeIA()
  if (bloqueio) return bloqueio

  let fd: FormData
  try {
    fd = await req.formData()
  } catch {
    return respostaErro('Não consegui ler o envio. Tente de novo.', 400)
  }
  const ctx = contextoDe(fd.get('contexto'))
  if (!ctx) return respostaErro('Faltou o contexto da OS.', 400)

  const e = await entradaDoForm(fd, {
    audio: 'Áudio do técnico (do grupo do WhatsApp) ou da atendente contando o serviço feito:',
    texto: 'Mensagem do técnico no grupo do WhatsApp (ou anotação da atendente):',
  })
  if (!e.ok) return respostaErro(e.erro, 400)

  const r = await chamarGemini({ instrucao: instrucaoOS(ctx, hojeSP()), schema: ESQUEMA_OS, entrada: e.entrada, origem: 'os' })
  return r.ok ? Response.json({ ok: true, data: r.dados }) : respostaErro(r.erro)
}
