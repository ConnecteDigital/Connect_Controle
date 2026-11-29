'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Ban, CalendarClock, Check, FileText, MapPin, RotateCcw, Share2, Trash2 } from 'lucide-react'
import { excluirChamado, mudarStatus, editarChamado } from '@/app/actions/chamados'
import { PROXIMOS, STATUS_LABEL } from '@/lib/domain/status'
import { parseDinheiro } from '@/lib/domain/dinheiro'
import { useToast } from '@/components/Toast'
import { Campo, btn, inputCls } from '@/components/ui'
import type { Chamado, StatusChamado } from '@/lib/types'

interface Props {
  chamado: Chamado
  tecnicos: { id: string; nome: string }[]
  motivos: { id: string; nome: string; status: string }[]
  hoje: string
  podeExcluir: boolean
}

type Alvo = Exclude<StatusChamado, 'executado'>

const ETAPAS: StatusChamado[] = ['chamado', 'agendado', 'no_local', 'executado']
const ICONE: Partial<Record<StatusChamado, React.ReactNode>> = {
  agendado: <CalendarClock size={15} />, no_local: <MapPin size={15} />, orcamento: <FileText size={15} />,
  terceirizado: <Share2 size={15} />, cancelado: <Ban size={15} />, chamado: <RotateCcw size={15} />,
}

/** Linha do funil: as 4 etapas reais, com o desfecho fora do caminho quando houver. */
export function Funil({ status }: { status: StatusChamado }) {
  const idx = ETAPAS.indexOf(status)
  const fora = idx === -1 // orçamento, terceirizado, cancelado
  return (
    <ol className="flex items-center gap-1.5 text-[12px]" aria-label="Etapas do chamado">
      {ETAPAS.map((e, i) => {
        const feito = !fora && i < idx
        const atual = !fora && i === idx
        return (
          <li key={e} className="flex min-w-0 items-center gap-1.5">
            <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${atual ? 'text-white' : feito ? 'bg-fg text-bg' : 'border border-line-strong text-faint'}`}
              style={atual ? { background: `var(--st-${e})` } : undefined}>
              {feito ? <Check size={11} strokeWidth={3} /> : i + 1}
            </span>
            <span className={`truncate ${atual ? 'font-semibold text-fg' : feito ? 'text-soft max-sm:hidden' : 'text-faint max-sm:hidden'}`}>{STATUS_LABEL[e]}</span>
            {i < ETAPAS.length - 1 && <span className={`h-px w-3 shrink-0 sm:w-8 ${feito ? 'bg-fg/40' : 'bg-line-strong'}`} />}
          </li>
        )
      })}
      {fora && (
        <li className="ml-1 flex items-center gap-1.5">
          <span className="h-px w-3 bg-line-strong" />
          <span className="pill" style={{ '--st': `var(--st-${status})` } as React.CSSProperties}>{STATUS_LABEL[status]}</span>
        </li>
      )}
    </ol>
  )
}

/** Ação principal de cada etapa (um botão laranja só). */
function principal(s: StatusChamado): Alvo | 'os' | null {
  switch (s) {
    case 'chamado': return 'agendado'
    case 'orcamento': return 'agendado'
    case 'agendado': return 'no_local'
    case 'no_local': return 'os'
    case 'cancelado': case 'terceirizado': return 'chamado'
    default: return null
  }
}

export function AcoesChamado({ chamado: c, tecnicos, motivos, hoje, podeExcluir }: Props) {
  const router = useRouter()
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<Alvo | 'motivo' | null>(null)
  const [confirmaExcluir, setConfirmaExcluir] = useState(false)

  const [agData, setAgData] = useState(c.agendado_data ?? hoje)
  const [agHora, setAgHora] = useState(c.agendado_hora?.slice(0, 5) ?? '')
  const [tecnicoId, setTecnicoId] = useState(c.tecnico_id ?? '')
  const [motivoId, setMotivoId] = useState('')
  const [motivoObs, setMotivoObs] = useState('')
  const [valor, setValor] = useState('')
  const [parceiro, setParceiro] = useState(c.parceiro ?? '')
  const [pct, setPct] = useState(String(c.percentual_terceirizado ?? 50))

  const prim = principal(c.status)
  const secundarios = PROXIMOS[c.status].filter((s): s is Alvo => s !== 'executado' && s !== prim)
  const motivosDe = (s: string) => motivos.filter((m) => m.status === s)
  const semForm: Alvo[] = ['no_local', 'chamado']

  function aplicar(s: Alvo, dados: Parameters<typeof mudarStatus>[2] = {}) {
    setErro(null)
    const anterior = c.status
    start(async () => {
      const r = await mudarStatus(c.id, s, dados)
      if (!r.ok) return setErro(r.erro)
      setAlvo(null)
      router.refresh()
      if (anterior !== 'executado') {
        toast(`Marcado como ${STATUS_LABEL[s]}`, {
          acao: { label: 'Desfazer', fazer: () => start(async () => { await editarChamado(c.id, { status: anterior }); router.refresh() }) },
        })
      }
    })
  }

  function iniciar(s: Alvo) {
    if (semForm.includes(s)) aplicar(s)
    else setAlvo(s)
  }

  function confirmar() {
    if (!alvo) return
    if (alvo === 'motivo') {
      start(async () => {
        const r = await editarChamado(c.id, { motivo_id: motivoId || null, motivo_obs: motivoObs || null })
        if (!r.ok) return setErro(r.erro)
        setAlvo(null); router.refresh(); toast('Motivo salvo')
      })
      return
    }
    const dados: Parameters<typeof mudarStatus>[2] = {}
    if (alvo === 'agendado') Object.assign(dados, { agendado_data: agData, agendado_hora: agHora || null, tecnico_id: tecnicoId || null })
    if (motivoId || motivoObs) Object.assign(dados, { motivo_id: motivoId || null, motivo_obs: motivoObs || null })
    if (alvo === 'orcamento' && valor) dados.valor_orcamento = parseDinheiro(valor)
    if (alvo === 'terceirizado') Object.assign(dados, { parceiro: parceiro || null, valor_terceirizado: parseDinheiro(valor), percentual_terceirizado: Number(pct) || 50 })
    aplicar(alvo, dados)
  }

  const rotulo = (s: Alvo | 'os') =>
    s === 'os' ? 'Executado · preencher OS' : s === 'chamado' ? 'Reabrir chamado' : s === 'agendado' && c.status === 'agendado' ? 'Reagendar' : s === 'agendado' ? 'Agendar' : s === 'no_local' ? 'Técnico no local' : `Marcar ${STATUS_LABEL[s].toLowerCase()}`

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {prim === 'os' || (c.status === 'agendado') ? (
          <>
            {c.status === 'agendado' && (
              <button type="button" disabled={pendente} onClick={() => iniciar('no_local')} className={btn.secundario} data-testid="acao-no_local">
                {ICONE.no_local} Técnico no local
              </button>
            )}
            <a href="#os" className={btn.primario} data-testid="acao-executado"><Check size={15} strokeWidth={2.5} /> Executado · preencher OS</a>
          </>
        ) : prim ? (
          <button type="button" disabled={pendente} onClick={() => iniciar(prim)} className={btn.primario} data-testid={`acao-${prim}`}>
            {ICONE[prim]} {rotulo(prim)}
          </button>
        ) : null}

        {secundarios.filter((s) => s !== 'no_local' || c.status !== 'agendado').map((s) => (
          <button key={s} type="button" disabled={pendente} data-testid={`acao-${s}`} onClick={() => iniciar(s)}
            className={s === 'cancelado' ? btn.fantasma + ' hover:!text-negative' : btn.fantasma}>
            {ICONE[s]} {s === 'chamado' ? 'Reabrir' : STATUS_LABEL[s]}
          </button>
        ))}
        {c.status === 'agendado' && (
          <button type="button" className={btn.fantasma} onClick={() => setAlvo('agendado')}>{ICONE.agendado} Reagendar</button>
        )}
        {c.status === 'chamado' && (
          <button type="button" className={btn.fantasma} onClick={() => setAlvo('motivo')}>Por que parou?</button>
        )}

        {podeExcluir && (
          confirmaExcluir ? (
            <span className="ml-auto flex items-center gap-1.5">
              <button type="button" className={btn.fantasma} onClick={() => setConfirmaExcluir(false)}>Manter</button>
              <button type="button" disabled={pendente} className={btn.perigo}
                onClick={() => start(async () => {
                  const r = await excluirChamado(c.id)
                  if (!r.ok) return setErro(r.erro)
                  toast(`${c.numero} excluído`)
                  router.push('/chamados')
                })}>
                Confirmar exclusão
              </button>
            </span>
          ) : (
            <button type="button" className={`${btn.icone} ml-auto hover:!text-negative`} onClick={() => setConfirmaExcluir(true)} aria-label="Excluir chamado" title="Excluir">
              <Trash2 size={16} />
            </button>
          )
        )}
      </div>

      {alvo && (
        <div className="anim-baixo rounded-xl border border-line bg-surface-2 p-4">
          <p className="mb-3 text-[13px] font-semibold">
            {alvo === 'motivo' ? 'Por que o chamado parou?' : alvo === 'agendado' ? (c.status === 'agendado' ? 'Reagendar' : 'Agendar visita') : `Marcar como ${STATUS_LABEL[alvo]}`}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {alvo === 'agendado' && (
              <>
                <Campo label="Data"><input type="date" value={agData} onChange={(e) => setAgData(e.target.value)} className={inputCls} /></Campo>
                <Campo label="Hora"><input type="time" value={agHora} onChange={(e) => setAgHora(e.target.value)} className={inputCls} /></Campo>
                <Campo label="Técnico">
                  <select value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)} className={inputCls}>
                    <option value="">A definir</option>
                    {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                  </select>
                </Campo>
              </>
            )}
            {alvo === 'orcamento' && (
              <Campo label="Valor passado"><input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="R$" className={`${inputCls} num`} /></Campo>
            )}
            {alvo === 'terceirizado' && (
              <>
                <Campo label="Parceiro"><input value={parceiro} onChange={(e) => setParceiro(e.target.value)} className={inputCls} /></Campo>
                <Campo label="Valor do serviço" dica="Pode preencher depois"><input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="R$" className={`${inputCls} num`} /></Campo>
                <Campo label="Nossa parte (%)"><input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="numeric" className={`${inputCls} num`} /></Campo>
              </>
            )}
            {(['cancelado', 'orcamento', 'terceirizado', 'motivo'] as string[]).includes(alvo) && (
              <>
                <Campo label="Motivo">
                  <select value={motivoId} onChange={(e) => setMotivoId(e.target.value)} className={inputCls}>
                    <option value="">{alvo === 'cancelado' ? 'Escolha…' : '—'}</option>
                    {motivosDe(alvo === 'motivo' ? 'chamado' : alvo).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </select>
                </Campo>
                <Campo label="Detalhe (opcional)" className="sm:col-span-2"><input value={motivoObs} onChange={(e) => setMotivoObs(e.target.value)} className={inputCls} /></Campo>
              </>
            )}
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" disabled={pendente} onClick={confirmar} className={btn.primario} data-testid="confirmar-acao">{pendente ? 'Salvando…' : 'Confirmar'}</button>
            <button type="button" onClick={() => setAlvo(null)} className={btn.fantasma}>Voltar</button>
          </div>
        </div>
      )}
      {erro && <p className="rounded-lg bg-[color-mix(in_srgb,var(--negative)_10%,transparent)] px-3 py-2 text-[13px] text-negative" role="alert">{erro}</p>}
    </div>
  )
}
