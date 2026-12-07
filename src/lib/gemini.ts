import { getSessao } from '@/lib/sessao'
import { podeOperar } from '@/lib/permissoes'
import { createClient } from '@/lib/supabase/server'
import { LIMITE_AUDIO_BYTES, LIMITE_TEXTO_IA, textoDaResposta } from '@/lib/domain/ia-chamado'
import { custoUsd, usoDaResposta, type UsoGemini } from '@/lib/domain/ia-uso'

/**
 * Chamada ao Gemini (Interactions API) usada pelas telas de "Preencher com IA".
 * Pede ao Google para não guardar a conversa; o uso (tokens, custo e o que a
 * IA respondeu) fica só no nosso banco, na tabela ia_uso.
 */

const URL_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/interactions'
const MODELO_PADRAO = 'gemini-3.5-flash-lite'

export type EntradaIA = { type: 'text'; text: string } | { type: 'audio'; data: string; mime_type: string }

export const respostaErro = (msg: string, status = 200) => Response.json({ ok: false, erro: msg }, { status })

/** Login + papel que lança chamado/OS + chave configurada. Devolve a resposta de erro, se houver. */
export async function exigeIA(): Promise<Response | null> {
  const sessao = await getSessao()
  if (!sessao) return respostaErro('Faça login novamente.', 401)
  if (!podeOperar(sessao.profile.papel)) return respostaErro('Seu acesso não usa a IA.', 403)
  if (!process.env.GEMINI_API_KEY) return respostaErro('A IA ainda não está ligada (falta a chave GEMINI_API_KEY na Vercel).')
  return null
}

const TIPOS_AUDIO: Record<string, string> = {
  wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', mp3: 'audio/mp3', mpeg: 'audio/mpeg',
  m4a: 'audio/m4a', mp4: 'audio/m4a', aac: 'audio/aac', webm: 'audio/webm', flac: 'audio/flac', amr: '',
}

/** Tipo do arquivo de áudio que o Gemini aceita (pelo tipo do navegador ou pela extensão). */
export function tipoDoAudio(f: { type: string; name?: string }): string | null {
  const t = f.type.split(';')[0].trim().toLowerCase()
  if (t === 'audio/x-m4a') return 'audio/m4a'
  if (t === 'audio/x-wav' || t === 'audio/wave') return 'audio/wav'
  if (t === 'audio/opus') return 'audio/ogg'
  if (Object.values(TIPOS_AUDIO).includes(t) && t) return t
  const ext = f.name?.split('.').pop()?.toLowerCase() ?? ''
  return TIPOS_AUDIO[ext] || null
}

/**
 * Lê do FormData os áudios (campo "audio", pode repetir) e o texto colado.
 * Devolve a entrada pronta para o Gemini ou a mensagem de erro.
 */
export async function entradaDoForm(fd: FormData, rotulos: { audio: string; texto: string }): Promise<{ ok: true; entrada: EntradaIA[] } | { ok: false; erro: string }> {
  const audios = fd.getAll('audio').filter((a): a is File => a instanceof Blob && a.size > 0)
  const texto = typeof fd.get('texto') === 'string' ? String(fd.get('texto')).trim().slice(0, LIMITE_TEXTO_IA) : ''
  const total = audios.reduce((s, a) => s + a.size, 0)
  if (total > LIMITE_AUDIO_BYTES) return { ok: false, erro: 'Áudio grande demais (passa de 4 MB). Mande menos áudios por vez.' }

  const entrada: EntradaIA[] = []
  if (audios.length) {
    entrada.push({ type: 'text', text: rotulos.audio + (audios.length > 1 ? ` (${audios.length} áudios, na ordem)` : '') })
    for (const a of audios) {
      const tipo = tipoDoAudio(a)
      if (!tipo) return { ok: false, erro: `Não sei ler o arquivo "${a.name || 'áudio'}". Use o áudio do WhatsApp (.ogg), mp3 ou m4a.` }
      entrada.push({ type: 'audio', data: Buffer.from(await a.arrayBuffer()).toString('base64'), mime_type: tipo })
    }
  }
  if (texto) entrada.push({ type: 'text', text: `${rotulos.texto}\n\n${texto}` })
  if (!entrada.length) return { ok: false, erro: 'Grave/mande um áudio ou cole o texto.' }
  return { ok: true, entrada }
}

/** Manda para o Gemini e devolve o JSON da resposta (ou a mensagem de erro em português). */
type ResultadoGemini = ({ ok: true; dados: unknown } | { ok: false; erro: string }) & { uso: UsoGemini | null }

export async function chamarGemini(o: { instrucao: string; schema: object; entrada: EntradaIA[]; origem: string }): Promise<ResultadoGemini> {
  const modelo = process.env.GEMINI_MODEL || MODELO_PADRAO
  let resp: Response
  try {
    resp = await fetch(URL_GEMINI, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '', 'Api-Revision': '2026-05-20' },
      body: JSON.stringify({
        model: modelo,
        system_instruction: o.instrucao,
        input: o.entrada,
        response_format: { type: 'text', mime_type: 'application/json', schema: o.schema },
        generation_config: { thinking_level: 'minimal' },
        // não guardar a conversa do cliente no Google
        store: false,
      }),
      signal: AbortSignal.timeout(50_000),
      cache: 'no-store',
    })
  } catch {
    return { ok: false, erro: 'A IA demorou demais para responder. Tente de novo.', uso: null }
  }

  const json = await resp.json().catch(() => null)
  const uso = usoDaResposta(json, modelo)
  const falha = (erro: string): ResultadoGemini => ({ ok: false, erro, uso })
  if (!resp.ok) {
    const msg = (json as { error?: { message?: string } } | null)?.error?.message ?? ''
    console.error(`[ia/${o.origem}] Gemini`, resp.status, msg.slice(0, 300))
    if (resp.status === 429) return falha('A IA está no limite de uso agora. Espere um minuto ou preencha à mão.')
    if (resp.status === 400 && /api key/i.test(msg)) return falha('A chave da IA (GEMINI_API_KEY) está errada.')
    if (resp.status === 402) return falha('A IA está sem crédito no Google (AI Studio > Billing). Preencha à mão por enquanto.')
    if (resp.status === 403) return falha('A chave da IA não tem permissão (confira o projeto/faturamento no Google).')
    return falha(`A IA deu erro (${resp.status}). Preencha à mão.`)
  }
  const r = textoDaResposta(json)
  return r.ok ? { ok: true, dados: r.dados, uso } : falha(r.erro)
}

const ORIGENS = ['gravacao', 'texto', 'arquivo'] as const
export const origemDoForm = (fd: FormData) => {
  const o = fd.get('origem')
  return ORIGENS.find((x) => x === o) ?? null
}

/**
 * Chama a IA, anota o uso na tabela ia_uso e devolve a resposta para a tela
 * (com o id do uso, que volta quando o chamado/OS for salvo).
 * Se anotar falhar, a IA funciona do mesmo jeito.
 */
export async function responderIA(o: { tipo: 'chamado' | 'os'; origem: (typeof ORIGENS)[number] | null; instrucao: string; schema: object; entrada: EntradaIA[] }): Promise<Response> {
  const t0 = Date.now()
  const r = await chamarGemini({ instrucao: o.instrucao, schema: o.schema, entrada: o.entrada, origem: o.tipo })
  let usoId: string | null = null
  try {
    const sb = await createClient()
    const { data, error } = await sb.from('ia_uso').insert({
      tipo: o.tipo,
      origem: o.origem,
      modelo: r.uso?.modelo ?? process.env.GEMINI_MODEL ?? MODELO_PADRAO,
      ok: r.ok,
      erro: r.ok ? null : r.erro.slice(0, 300),
      segundos: Math.round((Date.now() - t0) / 100) / 10,
      tokens_entrada: r.uso?.entrada ?? 0,
      tokens_saida: r.uso?.saida ?? 0,
      custo_usd: r.uso ? custoUsd(r.uso.modelo, r.uso.entrada, r.uso.saida) : 0,
      resposta: r.ok ? r.dados : null,
    }).select('id').single()
    if (error) console.error('[ia] uso', error.message)
    usoId = data?.id ?? null
  } catch (e) {
    console.error('[ia] uso', e)
  }
  return r.ok ? Response.json({ ok: true, data: r.dados, uso_id: usoId }) : respostaErro(r.erro)
}
