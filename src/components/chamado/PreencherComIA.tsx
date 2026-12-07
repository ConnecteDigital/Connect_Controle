'use client'

import { useEffect, useRef, useState } from 'react'
import { ClipboardPaste, FileAudio, Loader2, Mic, Sparkles, Square, X } from 'lucide-react'
import { btn, textareaCls } from '@/components/ui'
import { paraWav16k } from '@/lib/audio-wav'
import { LIMITE_AUDIO_BYTES, LIMITE_AUDIO_SEG, LIMITE_TEXTO_IA } from '@/lib/domain/ia-chamado'

type Modo = 'parado' | 'gravando' | 'colar' | 'lendo'
export type OrigemIA = 'gravacao' | 'texto' | 'arquivo'

const EH_AUDIO = /\.(ogg|oga|opus|mp3|m4a|mp4|aac|wav|webm|flac)$/i
const ehAudio = (f: File) => f.type.startsWith('audio/') || EH_AUDIO.test(f.name)

/**
 * Barra "Preencher com IA": grava um áudio, recebe arquivos de áudio
 * (os do grupo do WhatsApp, arrastando ou escolhendo) ou o texto colado,
 * e devolve o JSON que a IA montou. Nunca salva sozinha.
 */
export function PreencherComIA<R>({ endpoint, contexto, aoPreencher, textos, arquivos = false, variante = 'faixa' }: {
  endpoint: string
  contexto: unknown
  aoPreencher: (r: R, origem: OrigemIA, usoId: string | null) => void
  textos: { gravando: string; colar: string; botaoColar: string }
  /** mostra "Enviar áudio" (arquivos do WhatsApp) e aceita arrastar */
  arquivos?: boolean
  variante?: 'faixa' | 'cartao'
}) {
  const [modo, setModo] = useState<Modo>('parado')
  const [erro, setErro] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const [segundos, setSegundos] = useState(0)
  const [arrastando, setArrastando] = useState(false)
  const gravador = useRef<MediaRecorder | null>(null)
  const pedacos = useRef<Blob[]>([])
  const cancelado = useRef(false)
  const inputArquivo = useRef<HTMLInputElement>(null)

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

  async function enviar(dados: FormData, origem: OrigemIA) {
    const voltar: Modo = dados.has('texto') ? 'colar' : 'parado'
    setModo('lendo')
    setErro(null)
    dados.set('contexto', JSON.stringify(contexto))
    try {
      dados.set('origem', origem)
      const r = await fetch(endpoint, { method: 'POST', body: dados })
      const j = await r.json().catch(() => null) as { ok: boolean; data?: R; erro?: string; uso_id?: string | null } | null
      if (!j?.ok || !j.data) {
        setErro(j?.erro ?? (r.status === 413 ? 'Arquivo grande demais. Mande menos áudios por vez.' : 'A IA não respondeu. Tente de novo.'))
        setModo(voltar)
        return
      }
      aoPreencher(j.data, origem, j.uso_id ?? null)
      setTexto('')
      setModo('parado')
    } catch {
      setErro('Sem conexão com a IA. Tente de novo.')
      setModo(voltar)
    }
  }

  async function gravar() {
    setErro(null)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return setErro('Este navegador não grava áudio. Use "Colar".')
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
        return setErro('Não consegui ler o áudio gravado. Tente de novo ou use "Colar".')
      }
      const fd = new FormData()
      fd.append('audio', wav, 'gravacao.wav')
      await enviar(fd, 'gravacao')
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

  function mandarArquivos(lista: FileList | File[] | null) {
    setErro(null)
    const fs = Array.from(lista ?? []).filter(ehAudio)
    if (!fs.length) return setErro('Isso não é um áudio. Baixe o áudio do WhatsApp (.ogg) e mande aqui.')
    if (fs.reduce((s, f) => s + f.size, 0) > LIMITE_AUDIO_BYTES) return setErro('Áudios grandes demais (passa de 4 MB). Mande menos por vez.')
    const fd = new FormData()
    // na ordem do nome (o WhatsApp numera pela hora)
    fs.sort((a, b) => a.name.localeCompare(b.name)).forEach((f) => fd.append('audio', f, f.name))
    if (texto.trim()) fd.set('texto', texto)
    void enviar(fd, 'arquivo')
  }

  function lerTexto() {
    if (!texto.trim()) return setErro('Cole o texto primeiro.')
    const fd = new FormData()
    fd.set('texto', texto)
    void enviar(fd, 'texto')
  }

  const mmss = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`
  const caixa = variante === 'faixa'
    ? 'border-b border-line bg-[color-mix(in_srgb,var(--primary)_5%,transparent)] px-5 py-3'
    : 'rounded-[20px] bg-[color-mix(in_srgb,var(--primary)_6%,transparent)] p-4 shadow-[inset_0_0_0_1px_var(--border)]'

  return (
    <section className={`${caixa} ${arrastando ? 'outline-2 outline-dashed outline-primary' : ''}`} data-testid="ia-barra"
      onDragOver={arquivos ? (e) => { e.preventDefault(); setArrastando(true) } : undefined}
      onDragLeave={arquivos ? () => setArrastando(false) : undefined}
      onDrop={arquivos ? (e) => { e.preventDefault(); setArrastando(false); if (modo === 'parado' || modo === 'colar') mandarArquivos(e.dataTransfer.files) } : undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-soft">
          <Sparkles size={14} className="text-primary-ink" /> Preencher com IA
        </span>

        {modo === 'parado' && (
          <>
            {arquivos && (
              <button type="button" onClick={() => inputArquivo.current?.click()} className={`${btn.secundario} ${btn.pequeno} gap-1.5`} data-testid="ia-arquivo">
                <FileAudio size={14} /> Enviar áudio do WhatsApp
              </button>
            )}
            <button type="button" onClick={gravar} className={`${btn.secundario} ${btn.pequeno} gap-1.5 !bg-positive font-semibold !text-surface hover:opacity-90`} data-testid="ia-gravar">
              <Mic size={14} /> Gravar
            </button>
            <button type="button" onClick={() => { setErro(null); setModo('colar') }} className={`${btn.secundario} ${btn.pequeno} gap-1.5`} data-testid="ia-colar">
              <ClipboardPaste size={14} /> {textos.botaoColar}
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

      {arquivos && (
        <input ref={inputArquivo} type="file" accept="audio/*,.ogg,.opus,.oga,.m4a,.mp3" multiple hidden data-testid="ia-arquivo-input"
          onChange={(e) => { mandarArquivos(e.target.files); e.target.value = '' }} />
      )}

      {modo === 'parado' && arquivos && (
        <p className="mt-1.5 text-[12px] text-faint">No WhatsApp Web, baixe o áudio do técnico e arraste aqui (pode ser mais de um).</p>
      )}
      {modo === 'gravando' && <p className="mt-1.5 text-[12px] text-faint">{textos.gravando}</p>}

      {modo === 'colar' && (
        <div className="mt-2">
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={5} maxLength={LIMITE_TEXTO_IA} autoFocus
            placeholder={textos.colar} className={textareaCls} data-testid="ia-texto" />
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
