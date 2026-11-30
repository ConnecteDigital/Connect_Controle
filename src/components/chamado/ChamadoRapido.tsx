'use client'

import { atendePraca } from '@/lib/db/cadastros'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, MessageCircle, Phone } from 'lucide-react'
import { criarChamado, fichaPorTelefone } from '@/app/actions/chamados'
import { documentoValido, mascaraCpfCnpj } from '@/lib/domain/documento'
import { consultarCep } from '@/app/actions/clientes'
import { mascaraTelefone, telefoneBuscavel, normalizaTelefone } from '@/lib/domain/telefone'
import { mascaraCep, limpaCep } from '@/lib/domain/cep'
import { turnoDe, TURNO_LABEL } from '@/lib/domain/turno'
import { parseDinheiro } from '@/lib/domain/dinheiro'
import { haQuanto } from '@/lib/domain/formato'
import { hojeSP, horaSP } from '@/lib/domain/periodo'
import { Campo, StatusPill, inputCls, textareaCls, btn, Kbd } from '@/components/ui'
import type { Canal, Chamado, Contexto, FichaTelefone, HorarioComercial, StatusChamado, Turno } from '@/lib/types'

export interface DadosChamadoRapido {
  contexto: Contexto
  pracaNome: string
  marcaNome: string
  uf: string | null
  problemas: string[]
  tecnicos: { id: string; nome: string; praca_id: string | null; pracas_extra?: string[] }[]
  /** motivos de recusa: status = em que situação o chamado fica (chamado parado, orçamento, cancelado) */
  motivosRecusa: { id: string; nome: string; status: 'chamado' | 'orcamento' | 'cancelado' }[]
  horario: HorarioComercial
}

/** Como o chamado nasce. "aprovado" salva e abre a OS; "recusado" vira a situação do motivo. */
export type Situacao = 'chamado' | 'orcamento' | 'agendado' | 'aprovado' | 'recusado'
const SITUACOES: { v: Situacao; l: string; dica: string }[] = [
  { v: 'chamado', l: 'Chamado', dica: 'contato chegou, ainda sem visita' },
  { v: 'orcamento', l: 'Orçamento', dica: 'passou o preço e ficou só no orçamento' },
  { v: 'agendado', l: 'Agendado', dica: 'visita marcada' },
  { v: 'aprovado', l: 'Aprovado', dica: 'serviço fechado: já abre a OS' },
  { v: 'recusado', l: 'Recusado', dica: 'não fechou: escolha o motivo' },
]
const GRUPO_MOTIVO: Record<'chamado' | 'orcamento' | 'cancelado', string> = {
  chamado: 'Não quis seguir', orcamento: 'Orçamento não aprovado', cancelado: 'Cancelado / erro',
}

function Secao({ titulo, children, acao }: { titulo: string; children: React.ReactNode; acao?: React.ReactNode }) {
  return (
    <section className="border-b border-line px-5 py-4 last:border-0">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-faint">{titulo}</h3>
        {acao}
      </div>
      {children}
    </section>
  )
}

/**
 * Cadastro rápido de chamado: telefone primeiro (acha cliente e avisa
 * duplicado/negativado), CEP preenche o endereço, data/hora/turno sozinhos.
 * Usado na gaveta (qualquer tela) e na página /chamados/novo.
 */
export function ChamadoRapido({ dados, aoSalvar, idForm = 'form-chamado', aoMudarSalvando }: {
  dados: DadosChamadoRapido
  aoSalvar: (c: Chamado, situacao: Situacao) => void
  idForm?: string
  aoMudarSalvando?: (salvando: boolean) => void
}) {
  const [salvando, startSalvar] = useTransition()
  useEffect(() => { aoMudarSalvando?.(salvando) }, [salvando, aoMudarSalvando])
  const [erro, setErro] = useState<string | null>(null)

  const [telefone, setTelefone] = useState('')
  const [nome, setNome] = useState('')
  const [canal, setCanal] = useState<Canal>('whatsapp')
  const [clienteId, setClienteId] = useState<string | null>(null)
  const [fichaBruta, setFicha] = useState<FichaTelefone | null>(null)
  // a ficha só vale para o telefone que está digitado agora
  const ficha = fichaBruta && fichaBruta.telefone === normalizaTelefone(telefone) ? fichaBruta : null
  const [agora] = useState(() => Date.now())
  const [buscando, setBuscando] = useState(false)

  const [cep, setCep] = useState('')
  const [logradouro, setLogradouro] = useState('')
  const [numero, setNumero] = useState('')
  const [complemento, setComplemento] = useState('')
  const [bairro, setBairro] = useState('')
  const [cidade, setCidade] = useState('')
  const [uf, setUf] = useState(dados.uf ?? '')
  const [referencia, setReferencia] = useState('')
  const [cepStatus, setCepStatus] = useState<'ok' | 'erro' | 'buscando' | null>(null)

  const [data, setData] = useState(() => hojeSP())
  const [hora, setHora] = useState(() => horaSP())
  const [turnoManual, setTurnoManual] = useState<Turno | ''>('')
  const [editarQuando, setEditarQuando] = useState(false)
  const turnoAuto = turnoDe(data, hora, dados.horario)

  const [problema, setProblema] = useState('')
  const [obs, setObs] = useState('')
  const [situacao, setSituacao] = useState<Situacao>('chamado')
  const [agData, setAgData] = useState(() => hojeSP())
  const [agHora, setAgHora] = useState(() => horaSP())
  const [tecnicoId, setTecnicoId] = useState('')
  const [valorOrc, setValorOrc] = useState('')
  const [motivoId, setMotivoId] = useState('')
  const [cpf, setCpf] = useState('')
  const pedeCpf = situacao === 'agendado' || situacao === 'aprovado'

  const telRef = useRef<HTMLInputElement>(null)
  useEffect(() => { telRef.current?.focus() }, [])

  const tecnicos = dados.tecnicos.filter((t) => atendePraca(t, dados.contexto.praca_id))

  // ficha pelo telefone: cliente, negativado, chamados recentes na rede toda
  useEffect(() => {
    if (!telefoneBuscavel(telefone)) return
    const alvo = normalizaTelefone(telefone)
    const t = setTimeout(async () => {
      setBuscando(true)
      const r = await fichaPorTelefone(telefone)
      setBuscando(false)
      if (!r.ok || normalizaTelefone(telefone) !== alvo) return
      setFicha(r.data)
      const c = r.data.cliente
      setClienteId(c?.id ?? null)
      if (c) {
        setNome((v) => v || c.nome)
        setCep((v) => v || (c.cep ?? ''))
        setLogradouro((v) => v || (c.logradouro ?? ''))
        setNumero((v) => v || (c.numero ?? ''))
        setComplemento((v) => v || (c.complemento ?? ''))
        setBairro((v) => v || (c.bairro ?? ''))
        setCidade((v) => v || (c.cidade ?? ''))
        setUf((v) => v || (c.uf ?? ''))
        setReferencia((v) => v || (c.referencia ?? ''))
        setCpf((v) => v || (c.cpf_cnpj ? mascaraCpfCnpj(c.cpf_cnpj) : ''))
      }
    }, 300)
    return () => clearTimeout(t)
  }, [telefone])

  async function aoMudarCep(valor: string) {
    const m = mascaraCep(valor)
    setCep(m)
    if (limpaCep(m).length !== 8) { setCepStatus(null); return }
    setCepStatus('buscando')
    const r = await consultarCep(m)
    if (r.ok && r.data) {
      setLogradouro((v) => r.data!.logradouro || v)
      setBairro((v) => r.data!.bairro || v)
      setCidade(r.data.cidade)
      setUf(r.data.uf)
      setCepStatus('ok')
      document.getElementById(`${idForm}-numero`)?.focus()
    } else setCepStatus('erro')
  }

  function salvar() {
    setErro(null)
    if (!normalizaTelefone(telefone) && !nome.trim()) return setErro('Informe o telefone ou o nome do cliente.')
    if (situacao === 'agendado' && !agData) return setErro('Informe a data do agendamento.')
    if (situacao === 'recusado' && !motivoId) return setErro('Escolha o motivo da recusa.')
    if (pedeCpf && cpf.trim() && !documentoValido(cpf)) return setErro('CPF/CNPJ inválido — confira os números.')
    const motivo = dados.motivosRecusa.find((m) => m.id === motivoId)
    // aprovado nasce como chamado e a OS abre em seguida (ao salvar a OS ele vira executado)
    const status: StatusChamado = situacao === 'agendado' ? 'agendado' : situacao === 'orcamento' ? 'orcamento' : situacao === 'recusado' ? (motivo?.status ?? 'cancelado') : 'chamado'
    startSalvar(async () => {
      const r = await criarChamado({
        ...dados.contexto,
        cliente_id: clienteId, canal, data_contato: data, hora_contato: hora, turno: turnoManual || null,
        nome_contato: nome.trim() || null, telefone: telefone || null,
        cep: cep || null, logradouro: logradouro || null, numero_endereco: numero || null,
        complemento: complemento || null, bairro: bairro || null, cidade: cidade || null,
        uf: uf || null, referencia: referencia || null,
        problema: problema.trim() || null, status,
        agendado_data: status === 'agendado' ? agData : null,
        agendado_hora: status === 'agendado' && agHora ? agHora : null,
        tecnico_id: status === 'agendado' && tecnicoId ? tecnicoId : null,
        valor_orcamento: status === 'orcamento' ? parseDinheiro(valorOrc) : null,
        motivo_id: situacao === 'recusado' && motivoId ? motivoId : null,
        observacoes: obs.trim() || null,
      }, { cpf_cnpj: pedeCpf && cpf.trim() ? cpf.trim() : null })
      if (!r.ok) return setErro(r.erro)
      aoSalvar(r.data, situacao)
    })
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); salvar() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const recentes = (ficha?.chamados ?? []).filter((c) => agora - new Date(c.created_at).getTime() < 72 * 3600 * 1000)
  const chip = (ativo: boolean) =>
    `inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors ${ativo ? 'border-primary bg-primary-soft font-semibold text-fg' : 'border-line text-soft hover:border-line-strong hover:text-fg'}`

  return (
    <form id={idForm} onSubmit={(e) => { e.preventDefault(); salvar() }} className="flex flex-col">
      <Secao titulo="Situação">
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-chip p-1 sm:grid-cols-5">
          {SITUACOES.map((x) => (
            <button key={x.v} type="button" data-testid={`status-${x.v}`} onClick={() => setSituacao(x.v)} title={x.dica}
              className={`h-9 rounded-xl text-[13px] transition-colors ${situacao === x.v ? 'bg-surface font-semibold text-fg shadow-[0_1px_2px_rgba(0,0,0,.08)]' : 'text-soft hover:text-fg'}`}>
              {x.l}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[12px] text-faint">{SITUACOES.find((x) => x.v === situacao)?.dica}</p>
        {situacao === 'agendado' && (
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[150px_110px_1fr]">
            <Campo label="Data"><input data-testid="ag-data" type="date" value={agData} onChange={(e) => setAgData(e.target.value)} className={inputCls} /></Campo>
            <Campo label="Hora"><input data-testid="ag-hora" type="time" value={agHora} onChange={(e) => setAgHora(e.target.value)} className={inputCls} /></Campo>
            <Campo label="Técnico" className="col-span-2 sm:col-span-1">
              <select data-testid="tecnico" value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)} className={inputCls}>
                <option value="">A definir</option>
                {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </Campo>
          </div>
        )}
        {pedeCpf && (
          <Campo label="CPF/CNPJ do cliente" className="mt-3">
            <input data-testid="cpf" value={cpf} onChange={(e) => setCpf(mascaraCpfCnpj(e.target.value))} inputMode="numeric"
              placeholder="000.000.000-00" className={`${inputCls} num`} />
          </Campo>
        )}
        {situacao === 'orcamento' && (
          <div className="mt-3 grid gap-3 sm:grid-cols-[200px]">
            <Campo label="Valor passado (opcional)">
              <input data-testid="valor-orcamento" value={valorOrc} onChange={(e) => setValorOrc(e.target.value)} inputMode="decimal" placeholder="R$" className={`${inputCls} num`} />
            </Campo>
          </div>
        )}
        {situacao === 'recusado' && (
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_160px]">
            <Campo label="Motivo">
              <select data-testid="motivo" value={motivoId} onChange={(e) => setMotivoId(e.target.value)} className={inputCls}>
                <option value="">Escolha…</option>
                {(['chamado', 'orcamento', 'cancelado'] as const).map((g) => (
                  <optgroup key={g} label={GRUPO_MOTIVO[g]}>
                    {dados.motivosRecusa.filter((m) => m.status === g).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </optgroup>
                ))}
              </select>
            </Campo>
            {dados.motivosRecusa.find((m) => m.id === motivoId)?.status === 'orcamento' && (
              <Campo label="Valor passado (opcional)">
                <input value={valorOrc} onChange={(e) => setValorOrc(e.target.value)} inputMode="decimal" placeholder="R$" className={`${inputCls} num`} />
              </Campo>
            )}
          </div>
        )}
      </Secao>

      <Secao titulo="Contato" acao={buscando ? <span className="text-[12px] text-faint">procurando…</span> : ficha?.cliente && !ficha.negativado ? (
        <span className="inline-flex items-center gap-1 text-[12px] font-medium text-positive"><CheckCircle2 size={13} /> cliente encontrado</span>
      ) : null}>
        <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
          <Campo label="Telefone / WhatsApp">
            <input ref={telRef} data-testid="telefone" inputMode="tel" autoComplete="off" value={telefone} placeholder="(21) 99999-9999"
              onChange={(e) => setTelefone(mascaraTelefone(e.target.value))} className={`${inputCls} num h-10 text-[15px] font-semibold`} />
          </Campo>
          <Campo label="Nome do cliente">
            <input data-testid="nome" value={nome} onChange={(e) => setNome(e.target.value)} className={`${inputCls} h-10`} />
          </Campo>
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" className={chip(canal === 'whatsapp')} onClick={() => setCanal('whatsapp')}><MessageCircle size={14} /> WhatsApp</button>
          <button type="button" className={chip(canal === 'ligacao')} onClick={() => setCanal('ligacao')}><Phone size={14} /> Ligação</button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-soft">
          <span>Contato chegou</span>
          {!editarQuando ? (
            <>
              <b className="num text-fg">{data === hojeSP() ? 'hoje' : data.split('-').reverse().join('/')} às {hora}</b>
              <span>· {TURNO_LABEL[turnoManual || turnoAuto]}{!turnoManual && ' (automático)'}</span>
              <button type="button" className="text-primary-ink underline-offset-2 hover:underline" onClick={() => setEditarQuando(true)}>alterar</button>
            </>
          ) : (
            <div className="mt-1 grid w-full grid-cols-3 gap-2">
              <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputCls} aria-label="Data do contato" />
              <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={inputCls} aria-label="Hora do contato" />
              <select value={turnoManual} onChange={(e) => setTurnoManual(e.target.value as Turno | '')} className={inputCls} aria-label="Turno">
                <option value="">Auto ({TURNO_LABEL[turnoAuto]})</option>
                {(Object.keys(TURNO_LABEL) as Turno[]).map((t) => <option key={t} value={t}>{TURNO_LABEL[t]}</option>)}
              </select>
            </div>
          )}
        </div>

        {ficha?.negativado && (
          <div className="mt-3 flex gap-2 rounded-lg border border-negative/30 bg-[color-mix(in_srgb,var(--negative)_8%,transparent)] p-3 text-[13px]" data-testid="alerta-negativo">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-negative" />
            <div><b className="text-negative">Cliente negativado.</b> {ficha.cliente?.motivo_negativo}</div>
          </div>
        )}
        {recentes.length > 0 && (
          <div className="mt-3 rounded-lg border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-3 text-[13px]" data-testid="alerta-duplicado">
            <p className="font-semibold">Esse telefone já chamou {recentes.length > 1 ? `${recentes.length} vezes ` : ''}nos últimos 3 dias</p>
            <ul className="mt-1.5 flex flex-col gap-1">
              {recentes.slice(0, 4).map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <Link href={`/chamados?p=tudo&id=${c.id}`} target="_blank" className="num text-[12px] font-semibold underline underline-offset-2">{c.numero}</Link>
                  <span>{c.praca} · <b>{c.marca}</b></span>
                  <StatusPill status={c.status} />
                  <span className="text-soft">{haQuanto(c.created_at)}{c.atendente_nome ? ` · ${c.atendente_nome}` : ''}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-[12px] text-soft">Se for o mesmo serviço, abra o chamado existente em vez de criar outro.</p>
          </div>
        )}
      </Secao>

      <Secao titulo="Endereço do serviço">
        <div className="grid grid-cols-[1fr_96px] gap-3 sm:grid-cols-[120px_1fr_90px]">
          <Campo label={cepStatus === 'buscando' ? 'CEP · buscando' : cepStatus === 'erro' ? 'CEP · não achei' : 'CEP'}>
            <input data-testid="cep" inputMode="numeric" value={cep} onChange={(e) => aoMudarCep(e.target.value)} placeholder="00000-000" className={`${inputCls} num`} />
          </Campo>
          <Campo label="Rua" className="order-3 col-span-2 sm:order-none sm:col-span-1"><input value={logradouro} onChange={(e) => setLogradouro(e.target.value)} className={inputCls} /></Campo>
          <Campo label="Nº"><input id={`${idForm}-numero`} data-testid="numero" value={numero} onChange={(e) => setNumero(e.target.value)} className={inputCls} /></Campo>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_1fr_64px]">
          <Campo label="Complemento"><input value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="ap, bloco" className={inputCls} /></Campo>
          <Campo label="Bairro"><input data-testid="bairro" value={bairro} onChange={(e) => setBairro(e.target.value)} className={inputCls} /></Campo>
          <Campo label="Cidade"><input value={cidade} onChange={(e) => setCidade(e.target.value)} className={inputCls} /></Campo>
          <Campo label="UF"><input value={uf} maxLength={2} onChange={(e) => setUf(e.target.value.toUpperCase())} className={inputCls} /></Campo>
        </div>
        <Campo label="Ponto de referência" className="mt-3"><input value={referencia} onChange={(e) => setReferencia(e.target.value)} className={inputCls} /></Campo>
      </Secao>

      <Secao titulo="O que entupiu">
        <div className="flex flex-wrap gap-1.5">
          {dados.problemas.slice(0, 12).map((p) => (
            <button key={p} type="button" className={chip(problema === p)} onClick={() => setProblema(problema === p ? '' : p)}>{p}</button>
          ))}
        </div>
        <input data-testid="problema" value={problema} onChange={(e) => setProblema(e.target.value)} placeholder="ou descreva…" list={`${idForm}-problemas`} className={`${inputCls} mt-3`} />
        <datalist id={`${idForm}-problemas`}>{dados.problemas.map((p) => <option key={p} value={p} />)}</datalist>
        <Campo label="Observações" className="mt-3"><textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} className={textareaCls} /></Campo>
      </Secao>


      {erro && <p className="mx-5 mb-4 rounded-lg bg-[color-mix(in_srgb,var(--negative)_10%,transparent)] px-3 py-2 text-[13px] text-negative" role="alert">{erro}</p>}
    </form>
  )
}

/** Botão de salvar (fica no rodapé fixo da gaveta/página). */
export function BotaoSalvarChamado({ idForm = 'form-chamado', salvando = false }: { idForm?: string; salvando?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="hidden items-center gap-1 text-[12px] text-faint sm:inline-flex"><Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> salva · <Kbd>Esc</Kbd> fecha</span>
      <button type="submit" form={idForm} data-testid="salvar" disabled={salvando} className={`${btn.primario} ${btn.grande} w-full sm:w-auto`}>
        {salvando ? 'Salvando…' : 'Salvar chamado'}
      </button>
    </div>
  )
}
