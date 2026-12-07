'use client'

import { useEffect, useRef, useState } from 'react'
import { ClipboardPaste, Loader2, Mic, Sparkles, Square, X } from 'lucide-react'
import { btn, textareaCls } from '@/components/ui'
import { paraWav16k } from '@/lib/audio-wav'
import { LIMITE_AUDIO_SEG, LIMITE_TEXTO_IA, type ContextoIA, type RespostaIA } from '@/lib/domain/ia-chamado'

type Modo = 'parado' | 'gravando' | 'colar' | 'lendo'

/**
 * Barra "Preencher com IA" do Novo chamado: grava um áudio da atendente
 * ou recebe a conversa colada do WhatsApp e devolve os campos sugeridos.
 * Nunca salva sozinha.
 */
export function PreencherComIA({ contexto, aoPreencher }: {
  contexto: ContextoIA
  aoPreencher: (r: RespostaIA) => void
}) {
  const [modo, setModo] = useState<Modo>('parado')
  const [erro, setErro] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const [segundos, setSegundos] = useState(0)
  const gravador = useRef<MediaRecorder | null>(null)
  const pedacos = useRef<Blob[]>([])
  const cancelado = useRef(false)

  // relógio da gravação + corte no limite
  useEffect(() => {
    if (modo !== 'gravando') return
    const t = setInterval(() => setSegundos((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [modo])
  useEffect(() => {
    if (modo === 'gravando' && segundos >= LIMITE_AUDIO_SEG) gravador.current?.stop()
  }, [modo, segundos])
  // fechou a gaveta gravando: solta o microfone
  useEffect(() => () => {
    cancelado.current = true
    gravador.current?.stream.getTracks().forEach((t) => t.stop())
  }, [])

  async function enviar(dados: FormData) {
    setModo('lendo')
    setErro(null)
    dados.set('contexto', JSON.stringify(contexto))
    try {
      const r = await fetch('/api/ia/chamado', { method: 'POST', body: dados })
      const j = await r.json().catch(() => null) as { ok: boolean; data?: RespostaIA; erro?: string } | null
      if (!j?.ok || !j.data) {
        setErro(j?.erro ?? 'A IA não respondeu. Tente de novo.')
        setModo(dados.has('texto') ? 'colar' : 'parado')
        return
      }
      aoPreencher(j.data)
      setTexto('')
      setModo('parado')
    } catch {
      setErro('Sem conexão com a IA. Tente de novo.')
      setModo(dados.has('texto') ? 'colar' : 'parado')
    }
  }

  async function gravar() {
    setErro(null)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return setErro('Este navegador não grava áudio. Use "Colar conversa".')
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    } catch {
      return setErro('Não deu acesso ao microfone. Libere o microfone no cadeado da barra de endereço.')
    }
    const rec = new MediaRecorder(stream)
    pedacos.current = []
    cancelado.current = false
    rec.ondataavailable = (e) => { if (e.data.size) pedacos.current.push(e.data) }
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop())
      gravador.current = null
      if (cancelado.current) { setModo('parado'); return }
      const bruto = new Blob(pedacos.current, { type: rec.mimeType || 'audio/webm' })
      if (bruto.size < 2000) { setModo('parado'); setErro('Não peguei nada no áudio. Tente de novo.'); return }
      setModo('lendo')
      let wav: Blob
      try {
        wav = await paraWav16k(bruto)
      } catch {
        setModo('parado')
        return setErro('Não consegui ler o áudio gravado. Tente de novo ou use "Colar conversa".')
      }
      const fd = new FormData()
      fd.set('audio', wav, 'chamado.wav')
      await enviar(fd)
    }
    gravador.current = rec
    setSegundos(0)
    rec.start()
    setModo('gravando')
  }

  function parar(cancelar = false) {
    cancelado.current = cancelar
    gravador.current?.stop()
  }

  function lerTexto() {
    if (!texto.trim()) return setErro('Cole a conversa primeiro.')
    const fd = new FormData()
    fd.set('texto', texto)
    void enviar(fd)
  }

  const mmss = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`

  return (
    <section className="border-b border-line bg-[color-mix(in_srgb,var(--primary)_5%,transparent)] px-5 py-3" data-testid="ia-chamado">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-soft">
          <Sparkles size={14} className="text-primary-ink" /> Preencher com IA
        </span>

        {modo === 'parado' && (
          <>
            <button type="button" onClick={gravar} className={`${btn.secundario} ${btn.pequeno} gap-1.5`} data-testid="ia-gravar">
              <Mic size={14} /> Gravar áudio
            </button>
            <button type="button" onClick={() => { setErro(null); setModo('colar') }} className={`${btn.secundario} ${btn.pequeno} gap-1.5`} data-testid="ia-colar">
              <ClipboardPaste size={14} /> Colar conversa
            </button>
          </>
        )}

        {modo === 'gravando' && (
          <>
            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-negative">
              <span className="size-2 rounded-full bg-negative" /> gravando <b className="num">{mmss}</b>
              <span className="text-faint">/ {Math.floor(LIMITE_AUDIO_SEG / 60)}:{String(LIMITE_AUDIO_SEG % 60).padStart(2, '0')}</span>
            </span>
            <button type="button" onClick={() => parar(true)} className={`${btn.fantasma} ${btn.pequeno}`} aria-label="Cancelar gravação"><X size={14} /></button>
            <button type="button" onClick={() => parar()} className={`${btn.primario} ${btn.pequeno} gap-1.5`} data-testid="ia-parar">
              <Square size={12} /> Parar e preencher
            </button>
          </>
        )}

        {modo === 'lendo' && (
          <span className="inline-flex items-center gap-1.5 text-[13px] text-soft"><Loader2 size={14} className="animate-spin" /> a IA está lendo…</span>
        )}

        {modo === 'colar' && (
          <button type="button" onClick={() => { setModo('parado'); setErro(null) }} className={`${btn.fantasma} ${btn.pequeno}`}>cancelar</button>
        )}
      </div>

      {modo === 'gravando' && (
        <p className="mt-1.5 text-[12px] text-faint">Fale nome, telefone, endereço com número e bairro, o problema e se ficou agendado (dia, hora e técnico).</p>
      )}

      {modo === 'colar' && (
        <div className="mt-2">
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={5} maxLength={LIMITE_TEXTO_IA} autoFocus
            placeholder="Cole aqui a conversa do WhatsApp com o cliente (Ctrl+V)…" className={textareaCls} data-testid="ia-texto" />
          <div className="mt-2 flex justify-end">
            <button type="button" onClick={lerTexto} className={`${btn.primario} ${btn.pequeno} gap-1.5`} data-testid="ia-ler">
              <Sparkles size={14} /> Preencher
            </button>
          </div>
        </div>
      )}

      {erro && <p className="mt-2 text-[12.5px] text-negative" role="alert">{erro}</p>}
    </section>
  )
}
