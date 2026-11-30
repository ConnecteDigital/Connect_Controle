'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Eraser, PenLine } from 'lucide-react'

/* =====================================================================
   Quadro de assinatura com o dedo (ou mouse/caneta). Guarda os traços e
   redesenha ao mudar o tamanho da tela. Exporta um PNG transparente, com
   largura máxima de 720 px (fica bem abaixo do limite de 400 KB do banco).
   ===================================================================== */

type Ponto = { x: number; y: number }
const TINTA = '#1d1b18'
const LARGURA_MAX = 720

function desenha(ctx: CanvasRenderingContext2D, tracos: Ponto[][], escala: number, espessura: number) {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = TINTA
  ctx.fillStyle = TINTA
  ctx.lineWidth = espessura * escala
  for (const t of tracos) {
    if (t.length === 1) {
      ctx.beginPath()
      ctx.arc(t[0].x * escala, t[0].y * escala, (espessura * escala) / 2, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    ctx.moveTo(t[0].x * escala, t[0].y * escala)
    for (let i = 1; i < t.length - 1; i++) {
      const mx = (t[i].x + t[i + 1].x) / 2
      const my = (t[i].y + t[i + 1].y) / 2
      ctx.quadraticCurveTo(t[i].x * escala, t[i].y * escala, mx * escala, my * escala)
    }
    const u = t[t.length - 1]
    ctx.lineTo(u.x * escala, u.y * escala)
    ctx.stroke()
  }
}

export function QuadroAssinatura({ aoMudar, desabilitado = false, altura = 190 }: {
  /** PNG (data URL) depois de cada traço; null quando limpa */
  aoMudar: (png: string | null) => void
  desabilitado?: boolean
  altura?: number
}) {
  const caixa = useRef<HTMLDivElement>(null)
  const tela = useRef<HTMLCanvasElement>(null)
  const tracos = useRef<Ponto[][]>([])
  const atual = useRef<Ponto[] | null>(null)
  const tamanho = useRef({ w: 0, h: 0 })
  const [vazio, setVazio] = useState(true)

  const redesenha = useCallback(() => {
    const c = tela.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    const { w, h } = tamanho.current
    c.width = Math.round(w * dpr)
    c.height = Math.round(h * dpr)
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, c.width, c.height)
    desenha(ctx, tracos.current, dpr, 2.4)
  }, [])

  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width
      if (w === tamanho.current.w) return
      // mantém o desenho proporcional quando a largura muda (girar o celular)
      const antes = tamanho.current.w
      if (antes > 0) {
        const f = w / antes
        tracos.current = tracos.current.map((t) => t.map((p) => ({ x: p.x * f, y: p.y })))
      }
      tamanho.current = { w, h: altura }
      redesenha()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [altura, redesenha])

  const exporta = useCallback((): string | null => {
    if (!tracos.current.length) return null
    const { w, h } = tamanho.current
    const escala = Math.min(2, LARGURA_MAX / w)
    const off = document.createElement('canvas')
    off.width = Math.round(w * escala)
    off.height = Math.round(h * escala)
    const ctx = off.getContext('2d')
    if (!ctx) return null
    desenha(ctx, tracos.current, escala, 2.4)
    return off.toDataURL('image/png')
  }, [])

  const ponto = (e: React.PointerEvent<HTMLCanvasElement>): Ponto => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const inicia = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (desabilitado) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    atual.current = [ponto(e)]
    tracos.current = [...tracos.current, atual.current]
    redesenha()
  }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!atual.current) return
    e.preventDefault()
    const eventos = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]
    const r = e.currentTarget.getBoundingClientRect()
    for (const ev of eventos) atual.current.push({ x: ev.clientX - r.left, y: ev.clientY - r.top })
    redesenha()
  }
  const termina = () => {
    if (!atual.current) return
    atual.current = null
    setVazio(false)
    aoMudar(exporta())
  }
  const limpar = () => {
    tracos.current = []
    atual.current = null
    redesenha()
    setVazio(true)
    aoMudar(null)
  }

  return (
    <div>
      <div ref={caixa} className="relative overflow-hidden rounded-[20px] bg-white shadow-[inset_0_0_0_1px_rgba(29,27,24,.12)]" style={{ height: altura }}>
        <canvas ref={tela} aria-label="Quadro de assinatura" role="img"
          onPointerDown={inicia} onPointerMove={move} onPointerUp={termina} onPointerCancel={termina} onLostPointerCapture={termina}
          className={`absolute inset-0 size-full touch-none select-none ${desabilitado ? 'cursor-not-allowed opacity-60' : 'cursor-crosshair'}`} />
        {/* linha de base, como no papel */}
        <div className="pointer-events-none absolute inset-x-6 bottom-11 border-b border-dashed border-[#cfc9bf]" />
        {vazio && (
          <p className="pointer-events-none absolute inset-x-0 bottom-4 flex items-center justify-center gap-1.5 text-[12.5px] text-[#8f897f]">
            <PenLine size={14} /> Assine aqui com o dedo
          </p>
        )}
      </div>
      <div className="mt-2 flex justify-end">
        <button type="button" onClick={limpar} disabled={desabilitado || vazio}
          className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-soft transition-colors hover:bg-chip hover:text-fg disabled:opacity-40 disabled:hover:bg-transparent">
          <Eraser size={14} /> Limpar
        </button>
      </div>
    </div>
  )
}
