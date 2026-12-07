import { getSessao } from '@/lib/sessao'
import { podeOperar } from '@/lib/permissoes'
import { hojeSP, horaSP } from '@/lib/domain/periodo'
import {
  ESQUEMA_IA, LIMITE_AUDIO_BYTES, LIMITE_TEXTO_IA, instrucaoIA, textoDaResposta, type ContextoIA,
} from '@/lib/domain/ia-chamado'

/**
 * Preencher chamado com IA: recebe o áudio (WAV) ou a conversa colada,
 * manda para o Gemini (Interactions API) e devolve os campos sugeridos.
 * Não grava nada: quem salva é a atendente.
 * Route handler (e não server action) porque o áudio passa de 1 MB.
 */
export const maxDuration = 60

const URL_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/interactions'
const MODELO_PADRAO = 'gemini-3.5-flash-lite'

const erro = (msg: string, status = 200) => Response.json({ ok: false, erro: msg }, { status })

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
    }
  } catch {
    return null
  }
}

export async function POST(req: Request) {
  const sessao = await getSessao()
  if (!sessao) return erro('Faça login novamente.', 401)
  if (!podeOperar(sessao.profile.papel)) return erro('Seu acesso não lança chamado.', 403)

  const chave = process.env.GEMINI_API_KEY
  if (!chave) return erro('A IA ainda não está ligada (falta a chave GEMINI_API_KEY na Vercel).')

  let fd: FormData
  try {
    fd = await req.formData()
  } catch {
    return erro('Não consegui ler o envio. Tente de novo.', 400)
  }
  const ctx = contextoDe(fd.get('contexto'))
  if (!ctx) return erro('Faltou o contexto do formulário.', 400)

  const audio = fd.get('audio')
  const texto = typeof fd.get('texto') === 'string' ? String(fd.get('texto')).trim().slice(0, LIMITE_TEXTO_IA) : ''

  type Entrada = { type: 'text'; text: string } | { type: 'audio'; data: string; mime_type: string }
  const entrada: Entrada[] = []
  if (audio instanceof Blob && audio.size > 0) {
    if (audio.size > LIMITE_AUDIO_BYTES) return erro('Áudio muito longo. Grave até 1 minuto e meio.', 413)
    const dados = Buffer.from(await audio.arrayBuffer()).toString('base64')
    entrada.push({ type: 'text', text: 'Áudio da atendente ditando o chamado:' })
    entrada.push({ type: 'audio', data: dados, mime_type: 'audio/wav' })
  } else if (texto) {
    entrada.push({ type: 'text', text: `Conversa do WhatsApp com o cliente (ou anotação da atendente):\n\n${texto}` })
  } else {
    return erro('Grave um áudio ou cole a conversa.', 400)
  }

  const corpo = {
    model: process.env.GEMINI_MODEL || MODELO_PADRAO,
    system_instruction: instrucaoIA(ctx, hojeSP(), horaSP()),
    input: entrada,
    response_format: { type: 'text', mime_type: 'application/json', schema: ESQUEMA_IA },
    generation_config: { thinking_level: 'minimal' },
    // não guardar a conversa do cliente no Google
    store: false,
  }

  let resp: Response
  try {
    resp = await fetch(URL_GEMINI, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave, 'Api-Revision': '2026-05-20' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(45_000),
      cache: 'no-store',
    })
  } catch {
    return erro('A IA demorou demais para responder. Tente de novo.')
  }

  const json = await resp.json().catch(() => null)
  if (!resp.ok) {
    const msg = (json as { error?: { message?: string } } | null)?.error?.message ?? ''
    console.error('[ia/chamado] Gemini', resp.status, msg.slice(0, 300))
    if (resp.status === 429) return erro('A IA está no limite de uso agora. Espere um minuto ou preencha à mão.')
    if (resp.status === 400 && /api key/i.test(msg)) return erro('A chave da IA (GEMINI_API_KEY) está errada.')
    if (resp.status === 402) return erro('A IA está sem crédito no Google (AI Studio > Billing). Preencha à mão por enquanto.')
    if (resp.status === 403) return erro('A chave da IA não tem permissão (confira o projeto/faturamento no Google).')
    return erro(`A IA deu erro (${resp.status}). Preencha à mão.`)
  }

  const r = textoDaResposta(json)
  if (!r.ok) return erro(r.erro)
  return Response.json({ ok: true, data: r.dados })
}
