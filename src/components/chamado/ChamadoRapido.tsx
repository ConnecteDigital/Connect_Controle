'use client'

import { EscolhaTecnicos } from '@/components/chamado/EscolhaTecnicos'
import { nomesTecnicos } from '@/lib/domain/tecnicos'

import { atendePraca } from '@/lib/db/cadastros'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, MessageCircle, Phone, Sparkles, X } from 'lucide-react'
import { criarChamado, fichaPorTelefone } from '@/app/actions/chamados'
import { documentoValido, mascaraCpfCnpj } from '@/lib/domain/documento'
import { cepDoEndereco, consultarCep } from '@/app/actions/clientes'
import { mascaraTelefone, telefoneBuscavel, normalizaTelefone } from '@/lib/domain/telefone'
import { mascaraCep, limpaCep } from '@/lib/domain/cep'
import { turnoDe, TURNO_LABEL } from '@/lib/domain/turno'
import { haQuanto } from '@/lib/domain/formato'
import { hojeSP, horaSP } from '@/lib/domain/periodo'
import { Campo, StatusPill, inputCls, textareaCls, btn, Kbd } from '@/components/ui'
import { PreencherComIA, type OrigemIA } from '@/components/chamado/PreencherComIA'
import { normalizaSugestao, type ContextoIA, type RespostaIA, type SugestaoIA } from '@/lib/domain/ia-chamado'
import type { Campos } from '@/lib/domain/ia-uso'
import type { Canal, Chamado, Contexto, FichaTelefone, HorarioComercial, StatusChamado, Turno } from '@/lib/types'

export interface DadosChamadoRapido {
  contexto: Contexto
  pracaNome: string
  marcaNome: string
  uf: string | null
  problemas: string[]
  tecnicos: { id: string; nome: string; praca_id: string | null; pracas_extra?: string[] }[]
  /** motivos de recusa: status = em que situação o chamado fica (chamado parado, orçamento, cancelado) */
  motivosRecusa: { id: string; nome: string; status: 'chamado' | 'orcamento' | 'no_local' | 'cancelado' }[]
  /** zonas da praça (Rio: Sul, Norte, Oeste, Baixada) — vazio nas outras */
  regioes: { id: string; nome: string; praca_id: string }[]
  /** praças que cobrem várias cidades (ES): o chamado pede a cidade */
  pracasPorCidade: { id: string; cidades: string[] }[]
  /** todas as cidades de cada praça (a IA deduz a cidade quando não foi dita) */
  cidadesDasPracas?: { id: string; cidades: string[] }[]
  horario: HorarioComercial
}

/** "Pia da cozinha, Lavabo" ↔ ['Pia da cozinha', 'Lavabo'] — vários problemas no mesmo chamado. */
function problemasMarcados(texto: string): string[] {
  return texto.split(',').map((x) => x.trim()).filter(Boolean)
}
function alternaProblema(texto: string, p: string): string {
  const lista = problemasMarcados(texto)
  return (lista.includes(p) ? lista.filter((x) => x !== p) : [...lista, p]).join(', ')
}

/** Como o chamado nasce. "aprovado" salva e abre a OS; "recusado" vira a situação do motivo. */
export type Situacao = 'chamado' | 'orcamento' | 'agendado' | 'aprovado' | 'recusado'
const SITUACOES: { v: Situacao; l: string; dica: string }[] = [
  { v: 'chamado', l: 'Chamado', dica: 'contato chegou, ainda sem visita' },
  { v: 'orcamento', l: 'Orçamento', dica: 'só pediu o preço e não seguiu (WhatsApp/ligação)' },
  { v: 'agendado', l: 'Agendado', dica: 'visita marcada' },
  { v: 'aprovado', l: 'Aprovado', dica: 'serviço fechado: já abre a OS' },
  { v: 'recusado', l: 'Recusado', dica: 'não fechou: escolha o motivo' },
]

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
export function ChamadoRapido({ dados, aoSalvar, idForm = 'form-chamado', aoMudarSalvando, aoMudarSujo }: {
  dados: DadosChamadoRapido
  aoSalvar: (c: Chamado, situacao: Situacao) => void
  idForm?: string
  aoMudarSalvando?: (salvando: boolean) => void
  /** avisa quando há algo digitado (para não fechar e perder) */
  aoMudarSujo?: (sujo: boolean) => void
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
  // trocou a base dentro do formulário: o UF acompanha (se ninguém mexeu nele)
  const [ufBase, setUfBase] = useState(dados.uf ?? '')
  if ((dados.uf ?? '') !== ufBase) {
    setUfBase(dados.uf ?? '')
    if (!uf || uf === ufBase) setUf(dados.uf ?? '')
  }
  const [referencia, setReferencia] = useState('')
  const [localizacao, setLocalizacao] = useState('')
  const [cepStatus, setCepStatus] = useState<'ok' | 'erro' | 'buscando' | 'endereco' | 'naoAchou' | null>(null)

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
  const [tecs, setTecs] = useState<string[]>([])
  const tecnicoId = tecs[0] ?? ''
  const [motivoId, setMotivoId] = useState('')
  const [motivoObs, setMotivoObs] = useState('')
  const [cpf, setCpf] = useState('')
  // CPF/CNPJ que não confere: avisa uma vez; se ela salvar de novo com o mesmo número, salva
  const [cpfAceito, setCpfAceito] = useState('')
  const [regiaoId, setRegiaoId] = useState('')
  const zonas = dados.regioes.filter((r) => r.praca_id === dados.contexto.praca_id)
  const cidadesPraca = dados.pracasPorCidade.find((p) => p.id === dados.contexto.praca_id)?.cidades ?? null

  const sujo = [telefone, nome, cep, logradouro, numero, complemento, bairro, cidade, referencia, localizacao, problema, obs, cpf, motivoObs].some((v) => v.trim() !== '')
  useEffect(() => { aoMudarSujo?.(sujo) }, [sujo, aoMudarSujo])

  const telRef = useRef<HTMLInputElement>(null)
  useEffect(() => { telRef.current?.focus() }, [])

  const tecnicos = dados.tecnicos.filter((t) => atendePraca(t, dados.contexto.praca_id))

  // já tem endereço no formulário? (lido na hora em que a ficha do telefone chega)
  const temEndereco = useRef(false)
  useEffect(() => {
    temEndereco.current = [cep, logradouro, numero, bairro, complemento, referencia].some((v) => v.trim() !== '')
  }, [cep, logradouro, numero, bairro, complemento, referencia])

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
        // endereço do cadastro entra inteiro ou não entra: se já tem um
        // endereço no formulário (digitado ou da IA), não mistura com o antigo
        if (!temEndereco.current) {
          setCep(c.cep ?? '')
          setLogradouro(c.logradouro ?? '')
          setNumero(c.numero ?? '')
          setComplemento(c.complemento ?? '')
          setBairro(c.bairro ?? '')
          setCidade((v) => v || (c.cidade ?? ''))
          setUf((v) => c.uf || v)
          setReferencia(c.referencia ?? '')
        }
        setCpf((v) => v || (c.cpf_cnpj ? mascaraCpfCnpj(c.cpf_cnpj) : ''))
      }
    }, 300)
    return () => clearTimeout(t)
  }, [telefone])

  // IA: o que ela enxerga do formulário (nomes) e como a resposta volta para os campos
  const contextoIA: ContextoIA = {
    praca: dados.pracaNome,
    marca: dados.marcaNome,
    cidades: cidadesPraca,
    problemas: dados.problemas.filter((p) => p !== 'Outro'),
    tecnicos: tecnicos.map((t) => t.nome),
    motivos: dados.motivosRecusa.map((m) => m.nome),
    zonas: zonas.map((z) => z.nome),
  }
  const [ia, setIa] = useState<SugestaoIA | null>(null)
  const [viaIa, setViaIa] = useState<OrigemIA | null>(null)
  // uso da IA: o formulário logo depois da IA (e da busca do CEP) x o que foi salvo
  const usoIa = useRef<{ id: string; sugerido: Campos | null } | null>(null)
  const capturarIa = useRef(false)

  /** O formulário num formato simples, para comparar o que a IA pôs com o que foi salvo. */
  function camposDoForm(): Campos {
    const v = (x: string) => x.trim() || null
    return {
      telefone: normalizaTelefone(telefone) || null, nome: v(nome), cpf: cpf.replace(/\D/g, '') || null,
      cep: limpaCep(cep) || null, logradouro: v(logradouro), numero: v(numero), complemento: v(complemento),
      bairro: v(bairro), cidade: v(cidade), uf: v(uf), referencia: v(referencia),
      zona: zonas.find((z) => z.id === regiaoId)?.nome ?? null,
      problema: v(problema), observacoes: v(obs), canal, situacao,
      agendado: situacao === 'agendado' ? `${agData} ${agHora}`.trim() : null,
      tecnico: situacao === 'agendado' ? nomesTecnicos(tecnicos, tecs[0], tecs[1]) : null,
      motivo: situacao === 'recusado' ? dados.motivosRecusa.find((m) => m.id === motivoId)?.nome ?? null : null,
    }
  }
  useEffect(() => {
    if (!capturarIa.current || cepStatus === 'buscando') return
    if (usoIa.current) usoIa.current.sugerido = camposDoForm()
    capturarIa.current = false
  })

  function aplicarIA(r: RespostaIA, origem: OrigemIA, usoId: string | null) {
    setViaIa(origem)
    usoIa.current = usoId ? { id: usoId, sugerido: null } : null
    capturarIa.current = true
    const s = normalizaSugestao(r, {
      praca: dados.pracaNome, cidades: cidadesPraca, problemas: dados.problemas,
      tecnicos, motivos: dados.motivosRecusa, zonas,
      cidadesBase: dados.cidadesDasPracas?.find((x) => x.id === dados.contexto.praca_id)?.cidades ?? cidadesPraca ?? [],
    })
    setIa(s)
    if (s.telefone) setTelefone(mascaraTelefone(s.telefone))
    if (s.nome) setNome(s.nome)
    if (s.logradouro) setLogradouro(s.logradouro)
    if (s.numero) setNumero(s.numero)
    if (s.complemento) setComplemento(s.complemento)
    if (s.bairro) setBairro(s.bairro)
    // cidade deduzida (base/zona) não passa por cima da que a atendente escolheu
    if (s.cidade && (!s.cidadeDeduzida || !cidade.trim())) setCidade(s.cidade)
    if (s.cpf) setCpf(mascaraCpfCnpj(s.cpf))
    if (s.uf) setUf(s.uf)
    if (s.referencia) setReferencia(s.referencia)
    if (s.problema) setProblema(s.problema)
    if (s.observacoes) setObs(s.observacoes)
    if (s.canal) setCanal(s.canal)
    if (s.situacao) setSituacao(s.situacao)
    if (s.agData) setAgData(s.agData)
    if (s.agHora) setAgHora(s.agHora)
    if (s.tecnicoId) setTecs([s.tecnicoId])
    if (s.motivoId) setMotivoId(s.motivoId)
    if (s.regiaoId) setRegiaoId(s.regiaoId)
    // CEP por último: a busca completa rua/bairro/cidade oficiais
    if (s.cep) void aoMudarCep(s.cep)
    else if (s.logradouro && (s.cidade || cidade)) {
      const cid = s.cidadeDeduzida && cidade.trim() ? cidade : (s.cidade ?? cidade)
      void acharCep({ logradouro: s.logradouro, numero: s.numero ?? numero, bairro: s.bairro ?? bairro, cidade: cid, uf: s.uf ?? uf })
    }
  }

  /** Sem CEP: procura pela rua + número + bairro + cidade (Correios/ViaCEP). */
  async function acharCep(e: { logradouro: string; numero: string; bairro: string; cidade: string; uf: string }) {
    if (!e.logradouro.trim() || !e.cidade.trim() || !e.uf.trim()) return
    setCepStatus('buscando')
    const r = await cepDoEndereco(e)
    if (r.ok && r.data) {
      setCep((v) => v || r.data!)
      setCepStatus('endereco')
    } else setCepStatus('naoAchou')
  }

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
    const cpfDig = cpf.replace(/\D/g, '')
    if (cpfDig && !documentoValido(cpfDig) && cpfAceito !== cpfDig) {
      setCpfAceito(cpfDig)
      return setErro(`O ${cpfDig.length > 11 ? 'CNPJ' : 'CPF'} ${cpf} não confere (os últimos dígitos não batem). Confira com o cliente. Se é esse mesmo que ele mandou, clique em Salvar de novo.`)
    }
    if (cidadesPraca && !cidade.trim()) return setErro('Escolha a cidade do chamado.')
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
        tecnico2_id: status === 'agendado' && tecs[1] ? tecs[1] : null,
        motivo_id: situacao === 'recusado' && motivoId ? motivoId : null,
        motivo_obs: situacao === 'recusado' && motivoObs.trim() ? motivoObs.trim() : null,
        observacoes: obs.trim() || null,
      }, { cpf_cnpj: cpf.trim() || null, localizacao: localizacao.trim() || null, via_ia: viaIa, ia_uso: usoIa.current ? { id: usoIa.current.id, sugerido: usoIa.current.sugerido, final: camposDoForm() } : null, regiao_id: zonas.some((z) => z.id === regiaoId) ? regiaoId : null })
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
      <PreencherComIA<RespostaIA> endpoint="/api/ia/chamado" contexto={contextoIA} aoPreencher={aplicarIA}
        textos={{
          gravando: 'Fale nome, telefone, endereço com número e bairro, o problema e se ficou agendado (dia, hora e técnico).',
          colar: 'Cole aqui a conversa do WhatsApp com o cliente (Ctrl+V)…',
          botaoColar: 'Colar conversa',
        }} />
      {ia && (
        <div className="mx-5 mt-3 rounded-lg border border-line bg-surface p-3 text-[13px]" data-testid="ia-resultado">
          <div className="flex items-start gap-2">
            <Sparkles size={15} className="mt-0.5 shrink-0 text-primary-ink" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {ia.preenchidos ? `A IA preencheu ${ia.preenchidos} ${ia.preenchidos === 1 ? 'campo' : 'campos'}. Confira tudo antes de salvar.` : 'A IA não achou dados de chamado nisso.'}
              </p>
              {ia.resumo && <p className="mt-0.5 text-soft">{ia.resumo}</p>}
              {ia.avisos.length > 0 && (
                <ul className="mt-1.5 flex flex-col gap-0.5 text-[12.5px] text-[color-mix(in_srgb,var(--warning)_75%,var(--fg))]" data-testid="ia-avisos">
                  {ia.avisos.map((a) => <li key={a} className="flex gap-1.5"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{a}</li>)}
                </ul>
              )}
            </div>
            <button type="button" onClick={() => setIa(null)} className="text-faint hover:text-fg" aria-label="Fechar aviso da IA"><X size={14} /></button>
          </div>
        </div>
      )}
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
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[150px_110px]">
            <Campo label="Data"><input data-testid="ag-data" type="date" value={agData} onChange={(e) => setAgData(e.target.value)} className={inputCls} /></Campo>
            <Campo label="Hora"><input data-testid="ag-hora" type="time" value={agHora} onChange={(e) => setAgHora(e.target.value)} className={inputCls} /></Campo>
          </div>
        )}
        {situacao === 'agendado' && (
          <div className="mt-3">
            <p className="mb-1.5 text-[12px] font-medium text-soft">Técnico <span className="font-normal text-faint">· toque em até 2</span></p>
            <EscolhaTecnicos tecnicos={tecnicos} valor={tecs} aoMudar={setTecs} aDefinir testid="tecnico" />
          </div>
        )}
        {situacao === 'recusado' && (
          <div className="mt-3">
            <span className="text-[12px] font-medium text-soft">Motivo</span>
            <div className="mt-1.5 flex flex-wrap gap-2" data-testid="motivo">
              {dados.motivosRecusa.map((m) => (
                <button key={m.id} type="button" onClick={() => setMotivoId(m.id)} className={chip(motivoId === m.id)}>{m.nome}</button>
              ))}
            </div>
            <Campo label="Descrição (opcional)" className="mt-3">
              <textarea value={motivoObs} onChange={(e) => setMotivoObs(e.target.value)} rows={2} placeholder="O que aconteceu"
                className={`${inputCls} h-auto py-2`} data-testid="motivo-obs" />
            </Campo>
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
        <div className="mt-3 grid gap-3 sm:grid-cols-[200px_1fr]">
          <Campo label="CPF / CNPJ">
            <input data-testid="cpf" value={cpf} onChange={(e) => setCpf(mascaraCpfCnpj(e.target.value))} inputMode="numeric"
              placeholder="CPF ou CNPJ" className={`${inputCls} num`} />
            {[11, 14].includes(cpf.replace(/\D/g, '').length) && !documentoValido(cpf) && (
              <span className="mt-1 block text-[11.5px] text-warning" data-testid="cpf-aviso">não confere — confira os números</span>
            )}
          </Campo>
          {cidadesPraca && (
            <div className="min-w-0">
              <span className="text-[12px] font-medium text-soft">Cidade</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid="cidade-rapida">
                {cidadesPraca.slice(0, 6).map((c) => (
                  <button key={c} type="button" onClick={() => setCidade(cidade === c ? '' : c)} className={chip(cidade === c)}>{c}</button>
                ))}
              </div>
              <input data-testid="cidade" value={cidade} onChange={(e) => setCidade(e.target.value)} list={`${idForm}-cidades`}
                placeholder="ou digite a cidade…" className={`${inputCls} mt-2`} />
              <datalist id={`${idForm}-cidades`}>{cidadesPraca.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
          )}
          {zonas.length > 0 && (
            <div className="min-w-0">
              <span className="text-[12px] font-medium text-soft">Zona</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid="zona">
                {zonas.map((z) => (
                  <button key={z.id} type="button" onClick={() => setRegiaoId(regiaoId === z.id ? '' : z.id)} className={chip(regiaoId === z.id)}>
                    {z.nome.replace(/^Zona /, '')}
                  </button>
                ))}
              </div>
            </div>
          )}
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
          <Campo label={cepStatus === 'buscando' ? 'CEP · buscando' : cepStatus === 'erro' ? 'CEP · não achei' : cepStatus === 'endereco' ? 'CEP · pela rua' : cepStatus === 'naoAchou' ? 'CEP · não achei' : 'CEP'}>
            <input data-testid="cep" inputMode="numeric" value={cep} onChange={(e) => aoMudarCep(e.target.value)} placeholder="00000-000" className={`${inputCls} num`} />
          </Campo>
          <Campo label="Rua" className="order-3 col-span-2 sm:order-none sm:col-span-1"><input value={logradouro} onChange={(e) => setLogradouro(e.target.value)} className={inputCls} /></Campo>
          <Campo label="Nº"><input id={`${idForm}-numero`} data-testid="numero" value={numero} onChange={(e) => setNumero(e.target.value)} className={inputCls} /></Campo>
        </div>
        {!limpaCep(cep) && logradouro.trim() && cidade.trim() && uf.trim() && cepStatus !== 'buscando' && (
          <button type="button" onClick={() => acharCep({ logradouro, numero, bairro, cidade, uf })} data-testid="achar-cep"
            className="mt-1.5 text-[12px] text-primary-ink underline-offset-2 hover:underline">
            {cepStatus === 'naoAchou' ? 'Não achei o CEP só pela rua. Tentar de novo' : 'Sem CEP? Achar pelo endereço'}
          </button>
        )}
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_1fr_64px]">
          <Campo label="Complemento"><input value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="ap, bloco" className={inputCls} /></Campo>
          <Campo label="Bairro"><input data-testid="bairro" value={bairro} onChange={(e) => setBairro(e.target.value)} className={inputCls} /></Campo>
          <Campo label="Cidade"><input value={cidade} onChange={(e) => setCidade(e.target.value)} className={inputCls} /></Campo>
          <Campo label="UF"><input value={uf} maxLength={2} onChange={(e) => setUf(e.target.value.toUpperCase())} className={inputCls} /></Campo>
        </div>
        <Campo label="Ponto de referência" className="mt-3"><input value={referencia} onChange={(e) => setReferencia(e.target.value)} className={inputCls} /></Campo>
        <Campo label="Localização exata" className="mt-3" dica="Se o cliente mandou a localização no WhatsApp, cole aqui o link (ou as coordenadas). É ela que vai no romaneio para o técnico.">
          <input value={localizacao} onChange={(e) => setLocalizacao(e.target.value)} placeholder="cole o link do mapa ou -15.6181, -55.9957" className={inputCls} data-testid="localizacao" />
        </Campo>
      </Secao>

      <Secao titulo="O que entupiu" acao={<span className="text-[12px] text-faint">pode marcar mais de um</span>}>
        <div className="flex flex-wrap gap-1.5">
          {dados.problemas.filter((p) => p !== 'Outro').map((p) => (
            <button key={p} type="button" className={chip(problemasMarcados(problema).includes(p))} onClick={() => setProblema(alternaProblema(problema, p))}>{p}</button>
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
