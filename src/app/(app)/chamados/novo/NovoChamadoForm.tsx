'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { criarChamado, fichaPorTelefone } from '@/app/actions/chamados'
import { consultarCep } from '@/app/actions/clientes'
import { mascaraTelefone, telefoneBuscavel, normalizaTelefone } from '@/lib/domain/telefone'
import { mascaraCep, limpaCep } from '@/lib/domain/cep'
import { turnoDe, TURNO_LABEL } from '@/lib/domain/turno'
import { parseDinheiro } from '@/lib/domain/dinheiro'
import { haQuanto } from '@/lib/domain/formato'
import { STATUS_LABEL } from '@/lib/domain/status'
import { Campo, Card, btnPrimario, btnSecundario, inputCls } from '@/components/ui'
import type { Canal, Contexto, FichaTelefone, HorarioComercial, StatusChamado, Turno } from '@/lib/types'

interface Props {
  contexto: Contexto
  pracaNome: string
  marcaNome: string
  uf: string | null
  problemas: string[]
  tecnicos: { id: string; nome: string }[]
  motivosCancelamento: { id: string; nome: string }[]
  horario: HorarioComercial
  hoje: string
  agora: string
}

type StatusInicial = Extract<StatusChamado, 'chamado' | 'agendado' | 'orcamento' | 'cancelado'>

export function NovoChamadoForm(p: Props) {
  const router = useRouter()
  const [salvando, startSalvar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)

  // contato
  const [telefone, setTelefone] = useState('')
  const [nome, setNome] = useState('')
  const [canal, setCanal] = useState<Canal>('whatsapp')
  const [clienteId, setClienteId] = useState<string | null>(null)
  const [ficha, setFicha] = useState<FichaTelefone | null>(null)
  const [buscandoFicha, setBuscandoFicha] = useState(false)

  // endereço
  const [cep, setCep] = useState('')
  const [logradouro, setLogradouro] = useState('')
  const [numero, setNumero] = useState('')
  const [complemento, setComplemento] = useState('')
  const [bairro, setBairro] = useState('')
  const [cidade, setCidade] = useState('')
  const [uf, setUf] = useState(p.uf ?? '')
  const [referencia, setReferencia] = useState('')
  const [cepStatus, setCepStatus] = useState<'ok' | 'erro' | 'buscando' | null>(null)

  // quando
  const [data, setData] = useState(p.hoje)
  const [hora, setHora] = useState(p.agora)
  const [turnoManual, setTurnoManual] = useState<Turno | ''>('')
  const turnoAuto = turnoDe(data, hora, p.horario)

  // o quê
  const [problema, setProblema] = useState('')
  const [status, setStatus] = useState<StatusInicial>('chamado')
  const [agData, setAgData] = useState(p.hoje)
  const [agHora, setAgHora] = useState('')
  const [tecnicoId, setTecnicoId] = useState('')
  const [valorOrc, setValorOrc] = useState('')
  const [motivoId, setMotivoId] = useState('')
  const [obs, setObs] = useState('')

  const telRef = useRef<HTMLInputElement>(null)
  useEffect(() => telRef.current?.focus(), [])

  // Ficha pelo telefone (duplicado / negativado / preencher)
  useEffect(() => {
    if (!telefoneBuscavel(telefone)) {
      setFicha(null)
      return
    }
    const alvo = normalizaTelefone(telefone)
    const t = setTimeout(async () => {
      setBuscandoFicha(true)
      const r = await fichaPorTelefone(telefone)
      setBuscandoFicha(false)
      if (!r.ok || normalizaTelefone(telefone) !== alvo) return
      setFicha(r.data)
      const c = r.data.cliente
      if (c) {
        setClienteId(c.id)
        // preenche só o que está vazio
        setNome((v) => v || c.nome)
        setCep((v) => v || (c.cep ?? ''))
        setLogradouro((v) => v || (c.logradouro ?? ''))
        setNumero((v) => v || (c.numero ?? ''))
        setComplemento((v) => v || (c.complemento ?? ''))
        setBairro((v) => v || (c.bairro ?? ''))
        setCidade((v) => v || (c.cidade ?? ''))
        setUf((v) => v || (c.uf ?? ''))
        setReferencia((v) => v || (c.referencia ?? ''))
      } else {
        setClienteId(null)
      }
    }, 350)
    return () => clearTimeout(t)
  }, [telefone])

  async function aoMudarCep(valor: string) {
    const m = mascaraCep(valor)
    setCep(m)
    if (limpaCep(m).length !== 8) {
      setCepStatus(null)
      return
    }
    setCepStatus('buscando')
    const r = await consultarCep(m)
    if (r.ok && r.data) {
      setLogradouro(r.data.logradouro || logradouro)
      setBairro(r.data.bairro || bairro)
      setCidade(r.data.cidade)
      setUf(r.data.uf)
      setCepStatus('ok')
      document.getElementById('numero-endereco')?.focus()
    } else {
      setCepStatus('erro')
    }
  }

  function salvar() {
    setErro(null)
    if (!normalizaTelefone(telefone) && !nome.trim()) {
      setErro('Informe ao menos o telefone ou o nome do cliente.')
      return
    }
    if (status === 'agendado' && !agData) {
      setErro('Informe a data do agendamento.')
      return
    }
    if (status === 'cancelado' && !motivoId && !obs.trim()) {
      setErro('Escolha o motivo do cancelamento.')
      return
    }
    startSalvar(async () => {
      const r = await criarChamado({
        ...p.contexto,
        cliente_id: clienteId,
        canal,
        data_contato: data,
        hora_contato: hora,
        turno: turnoManual || null,
        nome_contato: nome.trim() || null,
        telefone: telefone || null,
        cep: cep || null, logradouro: logradouro || null, numero_endereco: numero || null,
        complemento: complemento || null, bairro: bairro || null, cidade: cidade || null,
        uf: uf || null, referencia: referencia || null,
        problema: problema.trim() || null,
        status,
        agendado_data: status === 'agendado' ? agData : null,
        agendado_hora: status === 'agendado' && agHora ? agHora : null,
        tecnico_id: status === 'agendado' && tecnicoId ? tecnicoId : null,
        valor_orcamento: status === 'orcamento' ? parseDinheiro(valorOrc) : null,
        motivo_id: status === 'cancelado' && motivoId ? motivoId : null,
        observacoes: obs.trim() || null,
      })
      if (!r.ok) {
        setErro(r.erro)
        return
      }
      router.push(`/chamados/${r.data.id}${status === 'agendado' ? '?romaneio=1' : ''}`)
    })
  }

  // Ctrl/⌘ + Enter salva de qualquer campo
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        salvar()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const outrosChamados = ficha?.chamados ?? []
  const recentes = outrosChamados.filter((c) => Date.now() - new Date(c.created_at).getTime() < 72 * 3600 * 1000)

  return (
    <form
      className="grid gap-4 lg:grid-cols-[1fr_340px]"
      onSubmit={(e) => {
        e.preventDefault()
        salvar()
      }}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Link href="/chamados" className="text-sm text-[var(--foreground-soft)] hover:underline">← Chamados</Link>
          <h1 className="text-xl font-bold">Novo chamado</h1>
          <span className="rounded-full bg-[var(--sidebar-bg)] px-3 py-1 text-xs font-semibold text-white">{p.pracaNome} · {p.marcaNome}</span>
        </div>

        <Card titulo="Contato">
          <div className="grid gap-3 sm:grid-cols-[220px_1fr]">
            <Campo label="Telefone / WhatsApp">
              <input ref={telRef} data-testid="telefone" inputMode="tel" value={telefone} placeholder="(21) 99999-9999"
                onChange={(e) => setTelefone(mascaraTelefone(e.target.value))} className={inputCls} />
            </Campo>
            <Campo label="Nome do cliente">
              <input data-testid="nome" value={nome} onChange={(e) => setNome(e.target.value)} className={inputCls} />
            </Campo>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            {(['whatsapp', 'ligacao'] as Canal[]).map((c) => (
              <button key={c} type="button" onClick={() => setCanal(c)}
                className={`rounded-full border px-3 py-1 ${canal === c ? 'border-[var(--primary)] bg-[var(--primary)]/10 font-semibold' : 'border-[var(--border)]'}`}>
                {c === 'whatsapp' ? 'WhatsApp' : 'Ligação'}
              </button>
            ))}
            {buscandoFicha && <span className="text-xs text-[var(--foreground-soft)]">procurando cliente…</span>}
            {ficha?.cliente && !ficha.negativado && (
              <span className="text-xs font-medium text-[var(--positive)]">✓ Cliente já cadastrado — dados preenchidos</span>
            )}
          </div>

          {ficha?.negativado && (
            <div className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800" data-testid="alerta-negativo">
              <b>⚠ Cliente negativado.</b> {ficha.cliente?.motivo_negativo}
            </div>
          )}
          {recentes.length > 0 && (
            <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="alerta-duplicado">
              <b>Esse telefone já chamou{recentes.length > 1 ? ` ${recentes.length} vezes` : ''} recentemente:</b>
              <ul className="mt-1 flex flex-col gap-1">
                {recentes.slice(0, 4).map((c) => (
                  <li key={c.id}>
                    <Link href={`/chamados/${c.id}`} className="underline" target="_blank">{c.numero}</Link>{' '}
                    · {c.praca} · <b>{c.marca}</b> · {STATUS_LABEL[c.status]} · {haQuanto(c.created_at)}
                    {c.atendente_nome && ` · ${c.atendente_nome}`}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs">Se for o mesmo serviço, abra o chamado existente em vez de criar outro.</p>
            </div>
          )}
        </Card>

        <Card titulo="Endereço do serviço">
          <div className="grid gap-3 sm:grid-cols-[140px_1fr_110px]">
            <Campo label={cepStatus === 'buscando' ? 'CEP (buscando…)' : cepStatus === 'erro' ? 'CEP (não encontrado)' : 'CEP'}>
              <input data-testid="cep" inputMode="numeric" value={cep} onChange={(e) => aoMudarCep(e.target.value)} placeholder="00000-000" className={inputCls} />
            </Campo>
            <Campo label="Rua">
              <input value={logradouro} onChange={(e) => setLogradouro(e.target.value)} className={inputCls} />
            </Campo>
            <Campo label="Número">
              <input id="numero-endereco" data-testid="numero" value={numero} onChange={(e) => setNumero(e.target.value)} className={inputCls} />
            </Campo>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_70px]">
            <Campo label="Complemento"><input value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="ap, bloco…" className={inputCls} /></Campo>
            <Campo label="Bairro"><input data-testid="bairro" value={bairro} onChange={(e) => setBairro(e.target.value)} className={inputCls} /></Campo>
            <Campo label="Cidade"><input value={cidade} onChange={(e) => setCidade(e.target.value)} className={inputCls} /></Campo>
            <Campo label="UF"><input value={uf} maxLength={2} onChange={(e) => setUf(e.target.value.toUpperCase())} className={inputCls} /></Campo>
          </div>
          <Campo label="Ponto de referência" className="mt-3">
            <input value={referencia} onChange={(e) => setReferencia(e.target.value)} className={inputCls} />
          </Campo>
        </Card>

        <Card titulo="O que entupiu">
          <div className="flex flex-wrap gap-2">
            {p.problemas.slice(0, 12).map((pr) => (
              <button key={pr} type="button" onClick={() => setProblema(pr)}
                className={`rounded-full border px-3 py-1 text-sm ${problema === pr ? 'border-[var(--primary)] bg-[var(--primary)]/10 font-semibold' : 'border-[var(--border)]'}`}>
                {pr}
              </button>
            ))}
          </div>
          <input data-testid="problema" value={problema} onChange={(e) => setProblema(e.target.value)} placeholder="ou descreva…" list="lista-problemas" className={`${inputCls} mt-3`} />
          <datalist id="lista-problemas">{p.problemas.map((pr) => <option key={pr} value={pr} />)}</datalist>
          <Campo label="Observações" className="mt-3">
            <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} className={inputCls} />
          </Campo>
        </Card>
      </div>

      {/* Coluna da direita: sempre à vista no notebook */}
      <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
        <Card titulo="Situação">
          <div className="grid grid-cols-2 gap-2">
            {(['chamado', 'agendado', 'orcamento', 'cancelado'] as StatusInicial[]).map((s) => (
              <button key={s} type="button" data-testid={`status-${s}`} onClick={() => setStatus(s)}
                className={`rounded-lg border px-3 py-2 text-sm ${status === s ? 'border-[var(--primary)] bg-[var(--primary)]/10 font-semibold' : 'border-[var(--border)]'}`}>
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>

          {status === 'agendado' && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Campo label="Data"><input data-testid="ag-data" type="date" value={agData} onChange={(e) => setAgData(e.target.value)} className={inputCls} /></Campo>
              <Campo label="Hora"><input data-testid="ag-hora" type="time" value={agHora} onChange={(e) => setAgHora(e.target.value)} className={inputCls} /></Campo>
              <Campo label="Técnico" className="col-span-2">
                <select data-testid="tecnico" value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)} className={inputCls}>
                  <option value="">A definir</option>
                  {p.tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                </select>
              </Campo>
            </div>
          )}
          {status === 'orcamento' && (
            <Campo label="Valor passado (opcional)" className="mt-3">
              <input value={valorOrc} onChange={(e) => setValorOrc(e.target.value)} inputMode="decimal" placeholder="R$" className={inputCls} />
            </Campo>
          )}
          {status === 'cancelado' && (
            <Campo label="Motivo" className="mt-3">
              <select value={motivoId} onChange={(e) => setMotivoId(e.target.value)} className={inputCls}>
                <option value="">Escolha…</option>
                {p.motivosCancelamento.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
            </Campo>
          )}
        </Card>

        <Card titulo="Contato chegou">
          <div className="grid grid-cols-2 gap-2">
            <Campo label="Data"><input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputCls} /></Campo>
            <Campo label="Hora"><input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={inputCls} /></Campo>
          </div>
          <Campo label="Turno" className="mt-2">
            <select value={turnoManual} onChange={(e) => setTurnoManual(e.target.value as Turno | '')} className={inputCls}>
              <option value="">Automático ({TURNO_LABEL[turnoAuto]})</option>
              {(Object.keys(TURNO_LABEL) as Turno[]).map((t) => <option key={t} value={t}>{TURNO_LABEL[t]}</option>)}
            </select>
          </Campo>
        </Card>

        {erro && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{erro}</p>}
        <button type="submit" disabled={salvando} className={`${btnPrimario} py-3 text-base`} data-testid="salvar">
          {salvando ? 'Salvando…' : status === 'agendado' ? 'Salvar e enviar romaneio' : 'Salvar chamado'}
        </button>
        <p className="text-center text-xs text-[var(--foreground-soft)]">Ctrl + Enter salva</p>
        <Link href="/chamados" className={btnSecundario}>Cancelar</Link>
      </aside>
    </form>
  )
}
