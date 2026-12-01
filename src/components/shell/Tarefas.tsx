'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Circle, ClipboardCheck, Copy, Send } from 'lucide-react'
import { Gaveta } from '@/components/Gaveta'
import { listarTarefas, type Tarefa, type Tarefas } from '@/app/actions/tarefas'
import { registrarRomaneio } from '@/app/actions/chamados'
import { useToast } from '@/components/Toast'
import { basesComCor } from '@/lib/domain/bases'
import { hojeSP, horaSP } from '@/lib/domain/periodo'
import type { Linha } from './AppShell'

/** Avisa o botão de tarefas que algo mudou (romaneio enviado, chamado agendado). */
export const EVENTO_TAREFAS = 'connect:tarefas'
export function avisarTarefas() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENTO_TAREFAS))
}

const DIA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

function minutosAte(t: Tarefa, hoje: string, agora: string): number | null {
  if (t.agendado_data !== hoje || !t.agendado_hora) return null
  const [h, m] = t.agendado_hora.split(':').map(Number)
  const [ah, am] = agora.split(':').map(Number)
  return h * 60 + m - (ah * 60 + am)
}

function quando(t: Tarefa, hoje: string): string {
  const hora = t.agendado_hora ? ` ${t.agendado_hora.slice(0, 5)}` : ''
  if (t.agendado_data === hoje) return `Hoje${hora}`
  const [y, m, d] = t.agendado_data.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const [hy, hm, hd] = hoje.split('-').map(Number)
  const amanha = new Date(Date.UTC(hy, hm - 1, hd + 1)).toISOString().slice(0, 10)
  if (t.agendado_data === amanha) return `Amanhã${hora}`
  return `${DIA[dt.getUTCDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}${hora}`
}

/**
 * Botão "Tarefas" do topo + painel: romaneios a enviar no grupo do técnico.
 * Atualiza sozinho (a cada minuto, ao voltar para a aba e quando um
 * romaneio é enviado/copiado em qualquer chamado).
 */
export function BotaoTarefas({ linhas }: { linhas: Linha[] }) {
  const [aberto, setAberto] = useState(false)
  const [dados, setDados] = useState<Tarefas | null>(null)
  const [relogio, setRelogio] = useState(() => ({ hoje: hojeSP(), agora: horaSP() }))

  const carregar = useCallback(async () => {
    const r = await listarTarefas()
    if (r.ok) setDados(r.data)
    setRelogio({ hoje: hojeSP(), agora: horaSP() })
  }, [])

  useEffect(() => {
    let vivo = true
    const vai = () => { listarTarefas().then((r) => { if (vivo && r.ok) setDados(r.data) }); setRelogio({ hoje: hojeSP(), agora: horaSP() }) }
    vai()
    const t = setInterval(vai, 60_000)
    window.addEventListener(EVENTO_TAREFAS, vai)
    window.addEventListener('focus', vai)
    return () => { vivo = false; clearInterval(t); window.removeEventListener(EVENTO_TAREFAS, vai); window.removeEventListener('focus', vai) }
  }, [])

  const toast = useToast()
  const pendentes = dados?.pendentes ?? []
  // hora de enviar: 30 min antes da visita (ou já passou)
  // faltando 30 min para a visita: o ícone fica vermelho piscando;
  // 15 min: aparece o alerta na tela; 10 min: o ícone também cresce
  const faltando = (lim: number) => pendentes.filter((t) => { const m = minutosAte(t, relogio.hoje, relogio.agora); return m !== null && m <= lim })
  const perto = faltando(30).length
  const atrasadas = faltando(15)
  const urgentes = atrasadas.length
  const critico = faltando(10).length > 0

  // enviar ou copiar já conclui a tarefa (some das pendentes na hora)
  function concluir(t: Tarefa) {
    setDados((d) => d && ({ pendentes: d.pendentes.filter((x) => x.id !== t.id), feitas: [{ ...t, romaneio_enviado_em: new Date().toISOString() }, ...d.feitas] }))
    void registrarRomaneio(t.id).then((r) => {
      if (!r.ok) toast(r.erro, { tipo: 'erro' })
      avisarTarefas()
    })
  }
  async function copiar(t: Tarefa) {
    if (!t.romaneio) return
    try {
      await navigator.clipboard.writeText(t.romaneio.texto)
      concluir(t)
      toast(t.romaneio.grupo ? 'Romaneio copiado — abrindo o grupo do técnico' : 'Romaneio copiado')
      if (t.romaneio.grupo) window.open(t.romaneio.grupo, '_blank')
    } catch { toast('Não deu para copiar', { tipo: 'erro' }) }
  }
  const pracas = [...new Map(linhas.map((l) => [l.praca_id, { id: l.praca_id, nome: l.praca }])).values()]
  const bases = basesComCor(pracas)
  const base = (id: string) => bases.find((b) => b.id === id)
  const marca = (id: string) => linhas.find((l) => l.marca_id === id)

  return (
    <>
      <style>{`@keyframes tarefa-pisca{0%,100%{background:#dc2626;color:#fff}50%{background:#fee2e2;color:#b91c1c}}
        .tarefa-pisca{animation:tarefa-pisca 1s ease-in-out infinite}`}</style>
      <button type="button" onClick={() => { setAberto(true); void carregar() }} aria-label={`Tarefas: ${pendentes.length} pendentes`} title="Tarefas"
        data-testid="botao-tarefas"
        className={`relative grid shrink-0 place-items-center rounded-full shadow-sombra transition-all ${
          critico ? 'tarefa-pisca size-[50px]' : perto ? 'tarefa-pisca size-[44px]' : 'size-[42px] bg-surface text-soft hover:text-fg'}`}>
        <ClipboardCheck size={critico ? 24 : 20} strokeWidth={perto ? 2.4 : 2} />
        {pendentes.length > 0 && (
          <span className={`num absolute -right-1 -top-1 grid min-w-[19px] place-items-center rounded-full px-1 text-[10.5px] font-bold leading-[19px] text-white ring-2 ring-bg ${perto ? 'bg-negative' : 'bg-primary'}`}>
            {pendentes.length > 99 ? '99+' : pendentes.length}
          </span>
        )}
      </button>

      {urgentes > 0 && !aberto && (
        <div role="alert" aria-live="assertive" data-testid="alerta-romaneio"
          className="alerta-romaneio fixed right-3 top-[74px] z-[45] w-[min(360px,calc(100vw-24px))] rounded-[20px] p-3.5 text-white shadow-[0_18px_40px_-12px_rgba(220,38,38,.65)]">
          <style>{`@keyframes alerta-pisca{0%,100%{background:#dc2626;box-shadow:0 0 0 0 rgba(220,38,38,.55)}50%{background:#991b1b;box-shadow:0 0 0 10px rgba(220,38,38,0)}}
            .alerta-romaneio{animation:alerta-pisca 1s ease-in-out infinite}
            @media (prefers-reduced-motion: reduce){.alerta-romaneio{animation-duration:2.4s}}`}</style>
          <p className="flex items-center gap-2 font-display text-[14px] font-bold uppercase tracking-[0.02em]">
            <AlertTriangle size={18} strokeWidth={2.6} /> Alerta · romaneio a enviar
          </p>
          <ul className="mt-1.5 space-y-0.5 text-[12.5px]">
            {atrasadas.slice(0, 3).map((t) => (
              <li key={t.id} className="truncate">
                <b className="uppercase">{t.bairro || t.cidade || 'Sem bairro'}</b> · {quando(t, relogio.hoje)} · ficha {t.numero.replace(/^CH-0*/, '')} · {t.nome_contato || 'Sem nome'}
              </li>
            ))}
            {atrasadas.length > 3 && <li className="opacity-90">e mais {atrasadas.length - 3}…</li>}
          </ul>
          <button type="button" onClick={() => { setAberto(true); void carregar() }}
            className="mt-2.5 h-9 w-full rounded-full bg-white text-[13px] font-bold text-[#b91c1c] transition-transform active:scale-[0.98]">
            Enviar agora
          </button>
        </div>
      )}

      <Gaveta aberta={aberto} aoFechar={() => setAberto(false)} titulo="Tarefas" largura="max-w-[460px]"
        sub={pendentes.length ? `${pendentes.length} romaneio${pendentes.length > 1 ? 's' : ''} para enviar no grupo do técnico` : 'Nenhum romaneio pendente'}>
        <div className="px-4 py-3">
          {dados === null && <div className="h-24 animate-pulse rounded-2xl bg-chip" />}
          {dados && pendentes.length === 0 && (
            <p className="rounded-2xl bg-surface-2 px-4 py-6 text-center text-[13px] text-soft">Tudo em dia. Quando um chamado for agendado, o envio do romaneio aparece aqui.</p>
          )}
          <ul className="flex flex-col gap-2">
            {pendentes.map((t) => {
              const min = minutosAte(t, relogio.hoje, relogio.agora)
              const atrasada = min !== null && min < 0
              const agora = min !== null && min >= 0 && min <= 30
              const b = base(t.praca_id)
              return (
                <li key={t.id} className={`rounded-2xl p-3.5 shadow-[inset_0_0_0_1px_var(--border)] ${atrasada ? 'bg-[color-mix(in_srgb,var(--negative)_7%,transparent)] shadow-[inset_0_0_0_1.5px_var(--negative)]' : agora ? 'bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] shadow-[inset_0_0_0_1.5px_var(--warning)]' : 'bg-surface'}`}>
                  <Link href={`/chamados?id=${t.id}&romaneio=1&praca=${t.praca_id}`} onClick={() => setAberto(false)} title="Abrir o chamado"
                    className="-m-1.5 flex items-start gap-2.5 rounded-xl p-1.5 transition-colors hover:bg-chip">
                    <Circle size={18} className="mt-0.5 shrink-0 text-faint" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-semibold uppercase leading-snug">
                        {(t.bairro || t.cidade || 'Sem bairro')} · {quando(t, relogio.hoje)}
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-soft">
                        Enviar romaneio · ficha <span className="num font-semibold text-fg">{t.numero.replace(/^CH-0*/, '') || t.numero}</span> · {t.nome_contato || 'Sem nome'}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {b && <span className="rounded-md px-1.5 py-px font-bold" style={{ color: b.cor, background: `color-mix(in srgb, ${b.cor} 13%, transparent)` }}>{b.curto}</span>}
                        {marca(t.marca_id) && <span className="inline-flex items-center gap-1 text-soft"><span className="size-1.5 rounded-full" style={{ background: marca(t.marca_id)!.cor ?? undefined }} />{marca(t.marca_id)!.marca}</span>}
                        {atrasada && <span className="font-semibold text-negative">passou da hora</span>}
                        {agora && <span className="font-semibold text-warning">enviar agora</span>}
                        {t.atendente_nome && <span className="text-faint">· {t.atendente_nome}</span>}
                      </div>
                    </div>
                  </Link>
                  {t.romaneio ? (
                    <div className="mt-2.5 flex gap-2">
                      <a href={t.romaneio.link} target="_blank" rel="noopener" onClick={() => concluir(t)} data-testid="tarefa-enviar"
                        className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-primary text-[13px] font-semibold text-on-primary transition-colors hover:bg-primary-dark">
                        <Send size={14} /> Enviar romaneio
                      </a>
                      <button type="button" onClick={() => void copiar(t)} data-testid="tarefa-copiar"
                        className="flex h-9 items-center justify-center gap-1.5 rounded-full bg-surface px-4 text-[13px] font-semibold shadow-[inset_0_0_0_1px_var(--border-strong)] transition-colors hover:bg-chip">
                        <Copy size={14} /> {t.romaneio.grupo ? 'Copiar e abrir grupo' : 'Copiar'}
                      </button>
                    </div>
                  ) : (
                    <Link href={`/chamados?id=${t.id}&romaneio=1&praca=${t.praca_id}`} onClick={() => setAberto(false)}
                      className="mt-2.5 flex h-9 items-center justify-center gap-1.5 rounded-full bg-primary text-[13px] font-semibold text-on-primary">
                      <Send size={14} /> Abrir e enviar romaneio
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>

          {!!dados?.feitas.length && (
            <>
              <p className="mb-2 mt-5 font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">Concluídas hoje</p>
              <ul className="flex flex-col gap-1.5">
                {dados.feitas.map((t) => (
                  <li key={t.id}>
                    <Link href={`/chamados?id=${t.id}&praca=${t.praca_id}`} onClick={() => setAberto(false)}
                      className="flex items-center gap-2.5 rounded-2xl bg-[color-mix(in_srgb,var(--positive)_8%,transparent)] px-3.5 py-2.5 text-[13px] hover:bg-[color-mix(in_srgb,var(--positive)_13%,transparent)]">
                      <CheckCircle2 size={17} className="shrink-0 text-positive" />
                      <span className="min-w-0 flex-1 truncate">
                        <b className="font-semibold uppercase">{t.bairro || t.cidade || 'Sem bairro'}</b>
                        <span className="text-soft"> · {t.nome_contato || 'Sem nome'}</span>
                      </span>
                      <span className="num shrink-0 text-[11.5px] text-positive">
                        {t.romaneio_enviado_em ? new Date(t.romaneio_enviado_em).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Gaveta>
    </>
  )
}
