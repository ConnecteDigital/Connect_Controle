'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { excluirChamado, mudarStatus, editarChamado } from '@/app/actions/chamados'
import { PROXIMOS, STATUS_LABEL } from '@/lib/domain/status'
import { parseDinheiro } from '@/lib/domain/dinheiro'
import { Campo, btnPrimario, btnSecundario, inputCls } from '@/components/ui'
import type { Chamado, StatusChamado } from '@/lib/types'

interface Props {
  chamado: Chamado
  tecnicos: { id: string; nome: string }[]
  motivos: { id: string; nome: string; status: string }[]
  hoje: string
  podeExcluir: boolean
}

type Alvo = Exclude<StatusChamado, 'executado'>

/** Botões do funil + mini-formulário de cada passo. */
export function AcoesChamado({ chamado: c, tecnicos, motivos, hoje, podeExcluir }: Props) {
  const router = useRouter()
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<Alvo | 'motivo' | null>(null)

  const [agData, setAgData] = useState(c.agendado_data ?? hoje)
  const [agHora, setAgHora] = useState(c.agendado_hora?.slice(0, 5) ?? '')
  const [tecnicoId, setTecnicoId] = useState(c.tecnico_id ?? '')
  const [motivoId, setMotivoId] = useState('')
  const [motivoObs, setMotivoObs] = useState('')
  const [valor, setValor] = useState('')
  const [parceiro, setParceiro] = useState(c.parceiro ?? '')
  const [pct, setPct] = useState(String(c.percentual_terceirizado ?? 50))

  const proximos = PROXIMOS[c.status].filter((s): s is Alvo => s !== 'executado')
  const podeExecutar = PROXIMOS[c.status].includes('executado')
  const motivosDe = (s: string) => motivos.filter((m) => m.status === s)

  function rodar(fn: () => Promise<{ ok: boolean; erro?: string }>) {
    setErro(null)
    start(async () => {
      const r = await fn()
      if (!r.ok) setErro(r.erro ?? 'Erro')
      else {
        setAlvo(null)
        router.refresh()
      }
    })
  }

  function confirmar() {
    if (!alvo) return
    if (alvo === 'motivo') {
      rodar(() => editarChamado(c.id, { motivo_id: motivoId || null, motivo_obs: motivoObs || null }))
      return
    }
    const dados: Parameters<typeof mudarStatus>[2] = {}
    if (alvo === 'agendado') Object.assign(dados, { agendado_data: agData, agendado_hora: agHora || null, tecnico_id: tecnicoId || null })
    if (['cancelado', 'orcamento', 'chamado', 'no_local', 'terceirizado'].includes(alvo) && (motivoId || motivoObs))
      Object.assign(dados, { motivo_id: motivoId || null, motivo_obs: motivoObs || null })
    if (alvo === 'orcamento' && valor) dados.valor_orcamento = parseDinheiro(valor)
    if (alvo === 'terceirizado') Object.assign(dados, { parceiro: parceiro || null, valor_terceirizado: parseDinheiro(valor), percentual_terceirizado: Number(pct) || 50 })
    rodar(() => mudarStatus(c.id, alvo, dados))
  }

  // passos sem formulário vão direto
  const semForm: Alvo[] = ['no_local', 'chamado']

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {proximos.map((s) => (
          <button key={s} type="button" disabled={pendente} data-testid={`acao-${s}`}
            onClick={() => (semForm.includes(s) ? rodar(() => mudarStatus(c.id, s)) : setAlvo(s))}
            className={s === 'cancelado' ? `${btnSecundario} text-red-700` : btnSecundario}>
            {s === 'chamado' ? 'Reabrir' : STATUS_LABEL[s]}
          </button>
        ))}
        {c.status === 'agendado' && (
          <button type="button" className={btnSecundario} onClick={() => setAlvo('agendado')}>Reagendar</button>
        )}
        {podeExecutar && (
          <a href="#os" className={btnPrimario} data-testid="acao-executado">Executado → preencher OS</a>
        )}
        {c.status === 'chamado' && (
          <button type="button" className={btnSecundario} onClick={() => setAlvo('motivo')}>Por que parou?</button>
        )}
        {podeExcluir && (
          <button type="button" disabled={pendente} className="ml-auto text-xs text-red-700 underline"
            onClick={() => confirm('Excluir este chamado? Ele vai para a lixeira do gestor.') &&
              start(async () => {
                const r = await excluirChamado(c.id)
                if (r.ok) router.push('/chamados')
                else setErro(r.erro)
              })}>
            Excluir
          </button>
        )}
      </div>

      {alvo && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3">
          <div className="mb-2 text-sm font-semibold">{alvo === 'motivo' ? 'Motivo' : `Marcar como ${STATUS_LABEL[alvo]}`}</div>
          <div className="grid gap-2 sm:grid-cols-3">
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
              <Campo label="Valor passado"><input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="R$" className={inputCls} /></Campo>
            )}
            {alvo === 'terceirizado' && (
              <>
                <Campo label="Parceiro"><input value={parceiro} onChange={(e) => setParceiro(e.target.value)} className={inputCls} /></Campo>
                <Campo label="Valor do serviço"><input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="R$ (pode preencher depois)" className={inputCls} /></Campo>
                <Campo label="Nossa parte (%)"><input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="numeric" className={inputCls} /></Campo>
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
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={pendente} onClick={confirmar} className={btnPrimario} data-testid="confirmar-acao">
              {pendente ? 'Salvando…' : 'Confirmar'}
            </button>
            <button type="button" onClick={() => setAlvo(null)} className={btnSecundario}>Voltar</button>
          </div>
        </div>
      )}
      {erro && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700" role="alert">{erro}</p>}
    </div>
  )
}
