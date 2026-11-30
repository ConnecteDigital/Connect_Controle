'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, Loader2, Trash2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useToast } from '@/components/Toast'

const BUCKET = 'os-fotos'

interface Foto { nome: string; url: string }

/** Reduz a foto do celular (até ~1600px, JPEG) antes de subir. */
async function comprimir(arquivo: File): Promise<Blob> {
  if (!arquivo.type.startsWith('image/') || arquivo.type === 'image/heic') return arquivo
  const img = await createImageBitmap(arquivo).catch(() => null)
  if (!img) return arquivo
  const escala = Math.min(1, 1600 / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * escala)
  canvas.height = Math.round(img.height * escala)
  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise((ok) => canvas.toBlob((b) => ok(b ?? arquivo), 'image/jpeg', 0.82))
}

/**
 * Fotos do serviço: foto que o técnico mandou, comprovante do cartão etc.
 * Ficam no Storage em <empresa>/<chamado>/ e só quem vê o chamado vê as fotos.
 */
export function FotosChamado({ empresaId, chamadoId, podeEditar = true, compacto = false }: {
  empresaId: string
  chamadoId: string
  podeEditar?: boolean
  compacto?: boolean
}) {
  const toast = useToast()
  const pasta = `${empresaId}/${chamadoId}`
  const [fotos, setFotos] = useState<Foto[] | null>(null)
  const [enviando, setEnviando] = useState(0)
  const [ampliada, setAmpliada] = useState<Foto | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const listar = useCallback(async (): Promise<Foto[]> => {
    const sb = createClient()
    const { data, error } = await sb.storage.from(BUCKET).list(pasta, { limit: 100, sortBy: { column: 'created_at', order: 'asc' } })
    if (error || !data?.length) return []
    const nomes = data.filter((f) => f.name && !f.name.startsWith('.')).map((f) => `${pasta}/${f.name}`)
    const { data: urls } = await sb.storage.from(BUCKET).createSignedUrls(nomes, 60 * 60)
    return (urls ?? []).filter((u) => u.signedUrl).map((u) => ({ nome: u.path ?? '', url: u.signedUrl as string }))
  }, [pasta])
  const carregar = useCallback(async () => setFotos(await listar()), [listar])

  useEffect(() => {
    let vivo = true
    listar().then((f) => { if (vivo) setFotos(f) })
    return () => { vivo = false }
  }, [listar])

  async function enviar(lista: FileList | null) {
    if (!lista?.length) return
    const sb = createClient()
    setEnviando(lista.length)
    for (const arq of Array.from(lista)) {
      const blob = await comprimir(arq)
      const ext = blob.type === 'image/jpeg' ? 'jpg' : (arq.name.split('.').pop() || 'jpg').toLowerCase()
      const nome = `${pasta}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
      const { error } = await sb.storage.from(BUCKET).upload(nome, blob, { contentType: blob.type || arq.type, upsert: false })
      if (error) toast(`Não deu para enviar ${arq.name}`, { tipo: 'erro' })
      setEnviando((n) => n - 1)
    }
    if (input.current) input.current.value = ''
    await carregar()
  }

  async function apagar(f: Foto) {
    const { error } = await createClient().storage.from(BUCKET).remove([f.nome])
    if (error) return toast('Não deu para apagar a foto', { tipo: 'erro' })
    setAmpliada(null)
    await carregar()
  }

  const tam = compacto ? 'size-16' : 'size-20'
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {fotos === null && <div className={`${tam} animate-pulse rounded-2xl bg-chip`} />}
        {fotos?.map((f) => (
          <button key={f.nome} type="button" onClick={() => setAmpliada(f)} className={`${tam} overflow-hidden rounded-2xl bg-chip`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.url} alt="Foto do serviço" className="size-full object-cover" />
          </button>
        ))}
        {podeEditar && (
          <button type="button" onClick={() => input.current?.click()} disabled={enviando > 0}
            className={`${tam} flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-line-strong text-[11px] text-soft transition-colors hover:border-primary hover:text-fg`}>
            {enviando > 0 ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
            {enviando > 0 ? `${enviando}…` : 'Foto'}
          </button>
        )}
        <input ref={input} type="file" accept="image/*" multiple capture="environment" className="hidden" onChange={(e) => enviar(e.target.files)} />
      </div>
      {fotos?.length === 0 && !podeEditar && <p className="text-[12.5px] text-faint">Sem fotos.</p>}

      {ampliada && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4" onClick={() => setAmpliada(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={ampliada.url} alt="Foto do serviço" className="max-h-full max-w-full rounded-2xl" onClick={(e) => e.stopPropagation()} />
          <div className="absolute right-4 top-4 flex gap-2">
            {podeEditar && (
              <button type="button" onClick={(e) => { e.stopPropagation(); void apagar(ampliada) }} className="grid size-10 place-items-center rounded-full bg-white/15 text-white hover:bg-negative" aria-label="Apagar foto"><Trash2 size={17} /></button>
            )}
            <button type="button" onClick={() => setAmpliada(null)} className="grid size-10 place-items-center rounded-full bg-white/15 text-white" aria-label="Fechar"><X size={18} /></button>
          </div>
        </div>
      )}
    </div>
  )
}
