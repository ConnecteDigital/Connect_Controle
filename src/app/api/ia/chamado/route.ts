import { hojeSP, horaSP } from '@/lib/domain/periodo'
import { ESQUEMA_IA, instrucaoIA, type ContextoIA } from '@/lib/domain/ia-chamado'
import { chamarGemini, entradaDoForm, exigeIA, respostaErro } from '@/lib/gemini'

/**
 * Preencher chamado com IA: recebe o áudio ou a conversa colada, manda para
 * o Gemini e devolve os campos sugeridos. Não grava nada: quem salva é a atendente.
 * Route handler (e não server action) porque o áudio passa de 1 MB.
 */
export const maxDuration = 60

function listaDe(v: unknown, max: number): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, max).map((x) => x.slice(0, 80)) : []
}

function contextoDe(bruto: FormDataEntryValue | null): ContextoIA | null {
  if (typeof bruto !== 'string') return null
  try {
    const c = JSON.parse(bruto)
    return {
      praca: String(c.praca ?? '').slice(0, 80),
      marca: String(c.marca ?? '').slice(0, 80),
      cidades: Array.isArray(c.cidades) ? listaDe(c.cidades, 80) : null,
      problemas: listaDe(c.problemas, 80),
      tecnicos: listaDe(c.tecnicos, 80),
      motivos: listaDe(c.motivos, 40),
      zonas: listaDe(c.zonas, 20),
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
  if (!ctx) return respostaErro('Faltou o contexto do formulário.', 400)

  const e = await entradaDoForm(fd, {
    audio: 'Áudio da atendente ditando o chamado (ou áudio do cliente):',
    texto: 'Conversa do WhatsApp com o cliente (ou anotação da atendente):',
  })
  if (!e.ok) return respostaErro(e.erro, 400)

  const r = await chamarGemini({ instrucao: instrucaoIA(ctx, hojeSP(), horaSP()), schema: ESQUEMA_IA, entrada: e.entrada, origem: 'chamado' })
  return r.ok ? Response.json({ ok: true, data: r.dados }) : respostaErro(r.erro)
}
