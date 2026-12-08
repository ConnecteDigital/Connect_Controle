'use client'

import { useState, useTransition, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRightLeft, Ban, CalendarClock, Check, Clock, Copy, FileText, MapPin, MessageCircle, Phone, RotateCcw, Send, Share2, Trash2 } from 'lucide-react'
import { editarChamado, excluirChamado, moverChamado, mudarStatus, registrarRomaneio } from '@/app/actions/chamados'
import { concluirRetorno } from '@/app/actions/retorno'
import { STATUS_LABEL } from '@/lib/domain/status'
import { foiRecusado, motivoRecusa } from '@/lib/domain/situacao'
import { parseDinheiro, formataDinheiro } from '@/lib/domain/dinheiro'
import { formataTelefone, linkWhatsappCliente } from '@/lib/domain/telefone'
import { dataBR, enderecoCompleto, linkMapa } from '@/lib/domain/romaneio'
import { diaIso, TURNO_LABEL } from '@/lib/domain/turno'
import { haQuanto } from '@/lib/domain/formato'
import { horaSP } from '@/lib/domain/periodo'
import { useToast } from '@/components/Toast'
import { Campo, StatusPill, btn, inputCls } from '@/components/ui'
import {
  Bolha, Etapas, Info, InfoGrade, LinhaTempo, PeekCabecalho, PeekCorpo, PeekSecao, Proximo,
} from '@/components/peek'
import { OsEditor } from './[id]/OsEditor'
import { EditarChamado } from './[id]/EditarChamado'
import type { RomaneioPronto } from '@/lib/romaneio-chamado'
import { geoUsavel, type GeoChamado } from '@/lib/domain/geo'
import { atendePraca, type Cadastros } from '@/lib/db/cadastros'
import type { ChamadoCompleto } from '@/lib/db/chamados'
import type { Chamado, HistoricoChamado, StatusChamado } from '@/lib/types'

const ETAPAS: StatusChamado[] = ['chamado', 'agendado', 'no_local', 'executado']
const DIA = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']
const CAMPO_LABEL: Record<string, string> = {
  nome_contato: 'nome', telefone: 'telefone', cep: 'CEP', logradouro: 'rua', numero_endereco: 'número',
  complemento: 'complemento', bairro: 'bairro', cidade: 'cidade', uf: 'UF', referencia: 'referência',
  problema: 'problema', agendado_data: 'data agendada', agendado_hora: 'hora agendada', tecnico_id: 'técnico',
  valor_orcamento: 'valor do orçamento', motivo_id: 'motivo', motivo_obs: 'obs. do motivo', parceiro: 'parceiro',
  valor_terceirizado: 'valor terceirizado', percentual_terceirizado: '% terceirizado', receita_terceirizado: 'receita terceirizado',
  observacoes: 'observações', canal: 'canal', data_contato: 'data do contato', hora_contato: 'hora do contato',
  turno_manual: 'turno', romaneio_enviado_em: 'romaneio enviado', cliente_id: 'cliente', pos_venda: 'pós-venda',
  regiao_manual: 'região', praca_id: 'praça', marca_id: 'marca', localizacao: 'localização',
}

type Alvo = Exclude<StatusChamado, 'executado'>

export interface DadosPeek extends ChamadoCompleto {
  romaneio: RomaneioPronto | null
  podeExcluir: boolean
  /** CPF/CNPJ da ficha do cliente (para a OS) */
  cliente_cpf?: string | null
  /** coordenadas que o sistema achou pelo endereço digitado */
  geo?: GeoChamado | null
}

export interface PeekProps {
  /** linha da lista — aparece na hora, antes do resto chegar */
  base: Chamado
  /** detalhes completos (histórico, OS, romaneio); null enquanto carrega */
  dados: DadosPeek | null
  cad: Pick<Cadastros, 'pracas' | 'marcas' | 'sites' | 'regioes' | 'tecnicos' | 'motivos' | 'servicos'>
  hoje: string
  destaqueRomaneio?: boolean
  abrirOs?: boolean
  podeOperar: boolean
  aoFechar: () => void
  /** abre o "Lançar retorno" já com este serviço */
  aoLancarRetorno?: (id: string) => void
}

function quando(data: string, hora: string | null, hoje: string) {
  const [y, m, d] = hoje.split('-').map(Number)
  const amanha = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
  const dia = data === hoje ? 'hoje' : data === amanha ? 'amanhã' : `${DIA[diaIso(data)]} ${dataBR(data).slice(0, 5)}`
  return hora ? `${dia} às ${hora.slice(0, 5)}` : dia
}

export function PeekChamado({ base, dados, cad, hoje, destaqueRomaneio, abrirOs, podeOperar, aoFechar, aoLancarRetorno }: PeekProps) {
  // enquanto os detalhes não chegam, mostra o que a lista já tem
  const c = dados?.chamado.id === base.id ? dados.chamado : base
  const completo = dados?.chamado.id === base.id ? dados : null
  const praca = cad.pracas.find((x) => x.id === c.praca_id)
  const marca = cad.marcas.find((x) => x.id === c.marca_id)
  const regiao = cad.regioes.find((x) => x.id === c.regiao_id)
  const motivo = cad.motivos.find((x) => x.id === c.motivo_id)
  const tecnicosPraca = cad.tecnicos.filter((t) => atendePraca(t, c.praca_id)).map((t) => ({ id: t.id, nome: t.nome }))
  const wa = c.telefone ? linkWhatsappCliente(c.telefone) : null
  const geo = completo?.geo ?? null
  const mapa = linkMapa(c, geo)
  const endereco = enderecoCompleto(c)
  const recusado = foiRecusado(c)
  const idx = recusado ? -1 : ETAPAS.indexOf(c.status)
  const fora = idx === -1
  // gaveta da OS: abre pelo "Aprovado" (ou pelo ?os=1 do novo chamado)
  const [osAberta, setOsAberta] = useState(!!abrirOs)

  return (
    <>
      <PeekCabecalho
        titulo={c.nome_contato || 'Sem nome'}
        sub={
          <span className="num">
            {c.numero} · {praca?.nome} · <span className="inline-flex items-center gap-1"><span className="size-1.5 rounded-full" style={{ background: marca?.cor ?? undefined }} />{marca?.nome_curto}</span>
            {regiao ? ` · ${regiao.nome}` : ''} · por {c.atendente_nome ?? '—'}, {haQuanto(c.created_at)}
            {c.retorno && <> · <b className="font-semibold text-[var(--st-no_local)]">Retorno</b>{c.retorno_de && <> de <a href={`/chamados?id=${c.retorno_de}&praca=${c.praca_id}`} className="font-semibold text-primary-ink hover:underline">serviço original</a></>}</>}
          </span>
        }
        acoes={podeOperar ? <EditarChamado key={`${c.updated_at}-${completo?.os?.id ?? ''}-${completo?.os?.tecnico2_id ?? ''}`} chamado={c} tecnicos={tecnicosPraca}
          os={completo?.os ? { id: completo.os.id, tecnico_id: completo.os.tecnico_id, tecnico2_id: completo.os.tecnico2_id ?? null } : null} /> : undefined}
        aoFechar={aoFechar}
      />
      <PeekCorpo>
        <Etapas etapas={ETAPAS.map((e) => STATUS_LABEL[e])} atual={fora ? 0 : idx} cor={`var(--st-${fora ? c.status : c.status})`} />
        {fora && (
          <div className="-mt-1.5 mb-3.5 flex flex-wrap items-center gap-2 px-[22px] text-[12.5px] text-soft">
            {recusado
              ? <span className="pill" style={{ '--st': 'var(--st-cancelado)' } as CSSProperties} data-testid="situacao-recusado">Recusado</span>
              : <StatusPill status={c.status} />}
            {recusado
              ? <span className="min-w-0"><b className="font-semibold text-fg">{motivoRecusa(c, cad.motivos)}</b>{c.motivo_obs ? ` — ${c.motivo_obs}` : ''}</span>
              : (motivo || c.motivo_obs) && <span className="min-w-0">{[motivo?.nome, c.motivo_obs].filter(Boolean).join(' — ')}</span>}
            {c.status === 'orcamento' && c.valor_orcamento != null && <span className="num">passado <b className="text-fg">{formataDinheiro(c.valor_orcamento)}</b></span>}
            {c.status === 'terceirizado' && (
              <span className="num">{c.parceiro || 'parceiro não informado'}{c.valor_terceirizado != null && <> · nossa parte ({c.percentual_terceirizado}%) <b className="text-fg">{formataDinheiro(c.receita_terceirizado)}</b></>}</span>
            )}
          </div>
        )}

        {c.marca_a_confirmar && podeOperar && <ConfirmarMarca c={c} cad={cad} />}

        {/* dados do cliente primeiro */}
        <InfoGrade>
          <Info rotulo="Telefone">
            <span className="num">{formataTelefone(c.telefone) || '—'}</span>
            <span className="mt-1 flex gap-1.5">
              {wa && <a href={wa} target="_blank" rel="noopener" className="inline-flex h-7 items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--positive)_12%,transparent)] px-2.5 text-[11.5px] font-semibold text-positive"><MessageCircle size={12} /> WhatsApp</a>}
              {c.telefone && <a href={`tel:${c.telefone.replace(/\D/g, '')}`} className="inline-flex h-7 items-center gap-1 rounded-full bg-chip px-2.5 text-[11.5px] font-medium text-soft hover:text-fg"><Phone size={12} /> Ligar</a>}
            </span>
          </Info>
          <Info rotulo="O que entupiu">{c.problema || <span className="text-faint">não informado</span>}</Info>
          <Info rotulo="Endereço" largo>
            {endereco || <span className="text-faint">sem endereço</span>}
            {mapa && <a href={mapa} target="_blank" rel="noopener" className="ml-1.5 inline-flex items-center gap-0.5 text-[12px] font-semibold text-primary-ink hover:underline" data-testid="link-mapa"><MapPin size={12} />{c.localizacao || geo?.precisao === 'exato' ? 'mapa (exato)' : geoUsavel(geo) ? 'mapa (só a rua)' : 'mapa'}</a>}
            {!c.localizacao && geo && !geoUsavel(geo) && (
              <span className="mt-1 block text-[12px] font-medium text-[var(--warning)]" data-testid="aviso-mapa">
                O Google não achou esse endereço com certeza — confira no mapa e cole a localização certa.
              </span>
            )}
            {!c.localizacao && geo?.precisao === 'rua' && (
              <span className="mt-1 block text-[12px] text-faint">Achou a rua, mas não o número: o link leva o técnico até a rua.</span>
            )}
            {podeOperar && <LocalizacaoExata key={c.localizacao ?? ''} c={c} destaque={!c.localizacao && !!geo && geo.precisao !== 'exato'} />}
          </Info>
          {c.observacoes && <Info rotulo="Observações" largo><span className="whitespace-pre-wrap font-normal">{c.observacoes}</span></Info>}
          <Info rotulo="Contato chegou" largo>
            <span className="num font-normal text-soft">{dataBR(c.data_contato).slice(0, 5)} {c.hora_contato.slice(0, 5)} · {c.canal === 'whatsapp' ? 'WhatsApp' : 'Ligação'} · {TURNO_LABEL[c.turno]}</span>
            {c.cliente_id && <a href={`/clientes?id=${c.cliente_id}`} className="ml-2 text-[12px] font-semibold text-primary-ink hover:underline">histórico do cliente →</a>}
          </Info>
        </InfoGrade>

        {podeOperar ? (
          <Funil key={`${c.id}-${c.status}-${c.updated_at}`} c={c} tecnicos={tecnicosPraca} hoje={hoje}
            motivos={cad.motivos.map((m) => ({ id: m.id, nome: m.nome, status: m.status }))}
            romaneio={completo?.romaneio ?? null} destaque={!!destaqueRomaneio} podeExcluir={!!completo?.podeExcluir} aoExcluir={aoFechar}
            temOs={!!completo?.os} aoAprovar={() => setOsAberta(true)} aoLancarRetorno={aoLancarRetorno}
            bases={cad.sites
              .map((st) => ({ praca_id: st.praca_id, marca_id: st.marca_id, praca: cad.pracas.find((p) => p.id === st.praca_id), marca: cad.marcas.find((m) => m.id === st.marca_id) }))
              .filter((b) => b.praca && b.marca)
              .sort((a, b) => (a.praca!.ordem - b.praca!.ordem) || (a.marca!.ordem - b.marca!.ordem))
              .map((b) => ({ praca_id: b.praca_id, marca_id: b.marca_id, nome: `${b.praca!.nome} · ${b.marca!.nome_curto ?? b.marca!.nome}` }))} />
        ) : c.agendado_data ? (
          <Proximo titulo={`Agendado · ${quando(c.agendado_data, c.agendado_hora, hoje)}`}><p className="mt-1 text-[13px]">{tecnicosPraca.find((t) => t.id === c.tecnico_id)?.nome ?? 'Técnico a definir'}</p></Proximo>
        ) : null}

        {completo && podeOperar && (
          <div className="mt-4">
            <OsEditor key={completo.os ? `${completo.os.id}-${completo.os.total}-${completo.os.valor_pago}-${completo.os.itens.length}-${completo.os.tecnico2_id ?? ''}` : 'nova'}
              chamadoId={c.id} empresaId={c.empresa_id} numeroChamado={c.numero} os={completo.os} servicos={cad.servicos} tecnicos={tecnicosPraca} tecnicoPadrao={c.tecnico_id}
              problema={c.problema} dataPadrao={c.agendado_data ?? c.data_contato ?? hoje}
              cliente={{ id: c.cliente_id, nome: c.nome_contato, telefone: c.telefone, endereco, cpf_cnpj: completo.cliente_cpf ?? null }}
              aberto={osAberta} aoMudarAberto={setOsAberta} />
          </div>
        )}

        <PeekSecao titulo="Histórico">
          {completo ? <LinhaTempo itens={completo.historico.slice().reverse().map((h) => ({ id: h.id, cor: corHist(h), texto: textoHist(h) }))} />
            : <div className="flex flex-col gap-2.5 px-[22px]">{[0, 1, 2].map((i) => <span key={i} className="h-3.5 animate-pulse rounded-full bg-chip" style={{ width: `${70 - i * 12}%` }} />)}</div>}
        </PeekSecao>
      </PeekCorpo>
    </>
  )
}

/** Importado sem marca: a atendente diz se foi SOS ou Rápido. */
/**
 * Localização exata (o que o cliente mandou no WhatsApp). Sem ela o romaneio
 * leva uma busca pelo endereço, que o Google erra bastante.
 */
function LocalizacaoExata({ c, destaque }: { c: Chamado; destaque: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [aberto, setAberto] = useState(false)
  const [valor, setValor] = useState(c.localizacao ?? '')
  function salvar(texto: string | null) {
    start(async () => {
      const r = await editarChamado(c.id, { localizacao: texto })
      if (!r.ok) return toast(r.erro, { tipo: 'erro' })
      toast(texto ? 'Localização salva — o romaneio já usa ela' : 'Localização removida')
      setAberto(false)
      router.refresh()
    })
  }
  if (!aberto) {
    return (
      <span className="mt-1 flex flex-wrap items-center gap-x-2 text-[12px]">
        {c.localizacao
          ? <button type="button" onClick={() => setAberto(true)} className="font-medium text-soft hover:text-fg hover:underline">trocar localização</button>
          : destaque
            ? <button type="button" onClick={() => setAberto(true)} data-testid="colar-localizacao"
                className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] px-2.5 py-1 font-semibold text-fg">
                <MapPin size={12} /> colar localização certa
              </button>
            : <button type="button" onClick={() => setAberto(true)} data-testid="colar-localizacao" className="font-medium text-soft hover:text-fg hover:underline">corrigir localização</button>}
      </span>
    )
  }
  return (
    <span className="mt-2 flex flex-col gap-2">
      <input autoFocus value={valor} onChange={(e) => setValor(e.target.value)} className={inputCls} data-testid="input-localizacao"
        placeholder="link do mapa que o cliente mandou, ou -15.6181, -55.9957"
        onKeyDown={(e) => { if (e.key === 'Enter' && valor.trim()) salvar(valor) }} />
      <span className="flex gap-2">
        <button type="button" disabled={pendente || !valor.trim()} onClick={() => salvar(valor)} className={btn.primario} data-testid="salvar-localizacao">{pendente ? 'Salvando…' : 'Salvar'}</button>
        <button type="button" onClick={() => setAberto(false)} className={btn.fantasma}>Cancelar</button>
        {c.localizacao && <button type="button" disabled={pendente} onClick={() => salvar(null)} className={`${btn.fantasma} ml-auto`}>Tirar</button>}
      </span>
    </span>
  )
}

function ConfirmarMarca({ c, cad }: { c: Chamado; cad: Pick<Cadastros, 'marcas' | 'sites'> }) {
  const router = useRouter()
  const toast = useToast()
  const [pendente, start] = useTransition()
  const marcas = cad.marcas.filter((m) => (cad.sites ?? []).some((s) => s.praca_id === c.praca_id && s.marca_id === m.id))
  return (
    <Proximo titulo="Marca a confirmar" className="mb-2.5 shadow-[inset_0_0_0_1.5px_var(--warning)]">
      <p className="mt-1.5 text-[13px] text-soft">Veio do sistema antigo sem dizer a marca. Qual site atendeu esse cliente?</p>
      <div className="mt-3 flex gap-2">
        {marcas.map((m) => (
          <button key={m.id} type="button" disabled={pendente} className={`${btn.secundario} flex-1`}
            onClick={() => start(async () => {
              const r = await editarChamado(c.id, { marca_id: m.id, marca_a_confirmar: false })
              if (!r.ok) return toast(r.erro, { tipo: 'erro' })
              toast(`${c.numero} · ${m.nome_curto}`)
              router.refresh()
            })}>
            <span className="size-2 rounded-full" style={{ background: m.cor ?? undefined }} /> É {m.nome_curto}
          </button>
        ))}
      </div>
    </Proximo>
  )
}

function corHist(h: HistoricoChamado) {
  const st = h.acao === 'status' || h.acao === 'criado' ? h.para : null
  return st ? `var(--st-${st})` : h.acao === 'excluido' ? 'var(--negative)' : 'var(--foreground-faint)'
}
function textoHist(h: HistoricoChamado) {
  const L = STATUS_LABEL as Record<string, string>
  const hora = new Date(h.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  return (
    <>
      {h.acao === 'criado' && <>Criou como <b className="text-fg">{L[h.para ?? ''] ?? h.para}</b></>}
      {h.acao === 'status' && <>{L[h.de ?? '']} → <b className="text-fg">{L[h.para ?? '']}</b></>}
      {h.acao === 'editado' && <>Alterou {(h.campos ?? []).map((k) => CAMPO_LABEL[k] ?? k).join(', ')}</>}
      {h.acao === 'os' && h.para === 'assinada' && <><b className="text-positive">Cliente assinou a OS</b> <span className="num">{h.de}</span></>}
      {h.acao === 'os' && h.para !== 'assinada' && <>Lançou a OS <b className="num text-fg">{h.para}</b></>}
      {h.acao === 'excluido' && <b className="text-negative">Excluiu o chamado</b>}
      {h.acao === 'restaurado' && <b className="text-fg">Restaurou o chamado</b>}
      <span className="num text-faint"> · {h.usuario_nome || 'sistema'} · {hora}</span>
    </>
  )
}

/* ------------------------------------------------------------------ funil */

/**
 * "Próximo passo" + ações do funil. Um botão laranja só por etapa:
 * chamado/orçamento → agendar; agendado → enviar romaneio; no local → OS.
 */
function Funil({ c, tecnicos, motivos, hoje, romaneio, destaque, podeExcluir, aoExcluir, temOs, aoAprovar, aoLancarRetorno, bases = [] }: {
  c: Chamado
  tecnicos: { id: string; nome: string }[]
  motivos: { id: string; nome: string; status: string }[]
  hoje: string
  romaneio: RomaneioPronto | null
  destaque: boolean
  podeExcluir: boolean
  aoExcluir: () => void
  temOs: boolean
  aoAprovar: () => void
  aoLancarRetorno?: (id: string) => void
  /** bases (praça · marca) que a usuária atende — para "Mover para outra base" */
  bases?: { praca_id: string; marca_id: string; nome: string }[]
}) {
  const router = useRouter()
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<Alvo | 'motivo' | 'recusado' | null>(null)
  const [confirmaExcluir, setConfirmaExcluir] = useState(false)
  const [movendo, setMovendo] = useState(false)
  const outrasBases = bases.filter((b) => !(b.praca_id === c.praca_id && b.marca_id === c.marca_id))
  const [destino, setDestino] = useState('')
  const [enviado, setEnviado] = useState(c.romaneio_enviado_em)

  const [agData, setAgData] = useState(c.agendado_data ?? hoje)
  const [agHora, setAgHora] = useState(() => c.agendado_hora?.slice(0, 5) ?? horaSP())
  const [tecnicoId, setTecnicoId] = useState(c.tecnico_id ?? '')
  const [motivoId, setMotivoId] = useState('')
  const [motivoObs, setMotivoObs] = useState('')
  const [valor, setValor] = useState('')
  const [parceiro, setParceiro] = useState(c.parceiro ?? '')
  const [pct, setPct] = useState(String(c.percentual_terceirizado ?? 50))

  const tecnico = tecnicos.find((t) => t.id === c.tecnico_id)?.nome
  const motivosDe = (s: string) => motivos.filter((m) => m.status === s)

  function aplicar(s: Alvo, dados: Parameters<typeof mudarStatus>[2] = {}) {
    setErro(null)
    const anterior = c.status
    start(async () => {
      const r = await mudarStatus(c.id, s, dados)
      if (!r.ok) return setErro(r.erro)
      setAlvo(null)
      router.refresh()
      if (anterior !== 'executado' && anterior !== s) {
        toast(`${c.numero} · ${STATUS_LABEL[s]}`, {
          acao: { label: 'Desfazer', fazer: () => start(async () => { await editarChamado(c.id, { status: anterior }); router.refresh() }) },
        })
      }
    })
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
    if (alvo === 'recusado') {
      const m = motivos.find((x) => x.id === motivoId)
      if (!m) return setErro('Escolha o motivo da recusa.')
      const para = m.status as Alvo
      const dadosR: Parameters<typeof mudarStatus>[2] = { motivo_id: m.id, motivo_obs: motivoObs || null }
      aplicar(para, dadosR)
      return
    }
    const dados: Parameters<typeof mudarStatus>[2] = {}
    if (alvo === 'agendado') Object.assign(dados, { agendado_data: agData, agendado_hora: agHora || null, tecnico_id: tecnicoId || null })
    if (motivoId || motivoObs) Object.assign(dados, { motivo_id: motivoId || null, motivo_obs: motivoObs || null })
    if (alvo === 'orcamento' && valor) dados.valor_orcamento = parseDinheiro(valor)
    if (alvo === 'terceirizado') Object.assign(dados, { parceiro: parceiro || null, valor_terceirizado: parseDinheiro(valor), percentual_terceirizado: Number(pct) || 50 })
    aplicar(alvo, dados)
  }

  function marcarEnviado() {
    setEnviado(new Date().toISOString())
    void registrarRomaneio(c.id).then(() => router.refresh())
  }
  async function copiarRomaneio() {
    if (!romaneio) return
    try {
      await navigator.clipboard.writeText(romaneio.texto)
      marcarEnviado()
      toast(romaneio.grupo ? 'Copiado — abrindo o grupo do técnico' : 'Romaneio copiado')
      if (romaneio.grupo) window.open(romaneio.grupo, '_blank')
    } catch { toast('Não deu para copiar', { tipo: 'erro' }) }
  }

  const recusado = foiRecusado(c)
  const decide = ['chamado', 'orcamento', 'agendado', 'no_local'].includes(c.status) && !temOs && !recusado
  const encerrado = c.status === 'cancelado' || c.status === 'terceirizado' || recusado
  const opcoesRecusa = motivos.filter((m) => m.status !== 'terceirizado')
  const acaoBaixa = `${btn.fantasma} ${btn.pequeno}`

  return (
    <>
      {/* romaneio / situação atual */}
      {c.status === 'agendado' && c.agendado_data ? (
        <Proximo titulo={`Agendado · ${quando(c.agendado_data, c.agendado_hora, hoje)}${tecnico ? ` com ${tecnico}` : ''}`}
          className={destaque && !enviado ? 'ring-2 ring-primary' : ''}>
          {romaneio ? <Bolha><span data-testid="texto-romaneio">{romaneio.texto}</span></Bolha>
            : <div className="mt-2.5 h-28 animate-pulse rounded-[4px_16px_16px_16px] bg-bolha" />}
          <div className="mt-3 flex gap-2">
            <a href={romaneio?.link ?? '#'} target="_blank" rel="noopener" onClick={marcarEnviado} data-testid="link-whatsapp"
              className={`${btn.primario} flex-1 ${romaneio ? '' : 'pointer-events-none opacity-50'}`}>
              <Send size={15} /> {enviado ? 'Reenviar romaneio' : 'Enviar romaneio'}
            </a>
            <button type="button" onClick={copiarRomaneio} disabled={!romaneio} className={btn.secundario} data-testid="copiar-romaneio">
              <Copy size={15} /> {romaneio?.grupo ? 'Copiar e abrir grupo' : 'Copiar'}
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5" data-testid="tecnico-rapido">
            <span className="mr-0.5 text-[12px] font-medium text-soft">Técnico</span>
            {[{ id: '', nome: 'A definir' }, ...tecnicos].map((t) => (
              <button key={t.id || 'nenhum'} type="button" disabled={pendente}
                onClick={() => {
                  if ((c.tecnico_id ?? '') === t.id) return
                  start(async () => {
                    const r = await editarChamado(c.id, { tecnico_id: t.id || null })
                    if (!r.ok) return setErro(r.erro)
                    toast(t.id ? `Técnico: ${t.nome}` : 'Técnico a definir')
                    router.refresh()
                  })
                }}
                className={`h-7 rounded-full px-2.5 text-[12px] transition-colors ${(c.tecnico_id ?? '') === t.id ? 'bg-ink font-semibold text-on-ink' : 'bg-surface text-soft shadow-[0_0_0_1px_var(--border)] hover:text-fg'}`}>
                {t.nome}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11.5px] text-faint">{enviado ? `Enviado ${new Date(enviado).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : 'Ainda não enviado ao técnico'}</p>
        </Proximo>
      ) : c.status === 'no_local' ? (
        <Proximo titulo={`Técnico no local${tecnico ? ` · ${tecnico}` : ''}`}>
          <p className="mt-1.5 text-[13px] text-soft">O cliente aprovou o serviço?</p>
        </Proximo>
      ) : (c.status === 'chamado' || c.status === 'orcamento') && !recusado && alvo !== 'agendado' ? (
        <Proximo titulo={c.status === 'orcamento' ? 'Orçamento enviado · aguardando resposta' : 'Próximo passo'}>
          <p className="mt-1.5 text-[13px] text-soft">{c.status === 'orcamento'
            ? 'Quando o cliente responder: aprovou, recusou, ou marque a visita.'
            : 'Marque a visita, ou diga logo se o cliente aprovou ou recusou.'}</p>
          <button type="button" disabled={pendente} onClick={() => setAlvo('agendado')} className={`${btn.secundario} mt-3 w-full`} data-testid="acao-agendado">
            <CalendarClock size={15} /> Agendar visita
          </button>
        </Proximo>
      ) : null}

      {alvo === 'agendado' && (
        <div className="mx-3.5 mt-2.5 rounded-[20px] bg-surface-2 p-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
          <p className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">{c.status === 'agendado' ? 'Reagendar' : 'Agendar visita'}</p>
          {formAgenda()}
        </div>
      )}

      {/* retorno: só o retorno (sem cobrança) ou teve serviço a mais (OS nova) */}
      {c.retorno && decide && alvo !== 'recusado' && alvo !== 'agendado' && (
        <div className="mx-3.5 mt-3 grid grid-cols-2 gap-2">
          <button type="button" disabled={pendente} data-testid="retorno-feito"
            onClick={() => start(async () => {
              const r = await concluirRetorno(c.id)
              if (!r.ok) return setErro(r.erro)
              toast(`${c.numero} · retorno feito`)
              router.refresh()
            })}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-positive text-[13.5px] font-semibold text-white shadow-[0_8px_18px_-10px_var(--positive)] transition active:scale-[0.98]">
            <Check size={17} strokeWidth={2.6} /> Retorno feito
          </button>
          <button type="button" onClick={aoAprovar} data-testid="retorno-com-servico"
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-surface text-[13.5px] font-semibold shadow-[inset_0_0_0_1.5px_var(--border-strong)] transition active:scale-[0.98]">
            <FileText size={16} /> Teve serviço a mais
          </button>
          <p className="col-span-2 text-center text-[11.5px] text-faint">Retorno feito = sem cobrança. Serviço a mais abre uma OS nova normal.</p>
        </div>
      )}

      {/* decisão: aprovado (vai para a OS) ou recusado (motivo) */}
      {!c.retorno && decide && alvo !== 'recusado' && alvo !== 'agendado' && (
        <div className="mx-3.5 mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={aoAprovar} data-testid="acao-aprovado"
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-positive text-[14px] font-semibold text-white shadow-[0_8px_18px_-10px_var(--positive)] transition active:scale-[0.98]">
            <Check size={17} strokeWidth={2.6} /> Aprovado
          </button>
          <button type="button" onClick={() => { setMotivoId(''); setAlvo('recusado') }} data-testid="acao-recusado"
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-negative text-[14px] font-semibold text-white shadow-[0_8px_18px_-10px_var(--negative)] transition active:scale-[0.98]">
            <Ban size={17} /> Recusado
          </button>
        </div>
      )}

      {alvo === 'recusado' && (
        <div className="anim-baixo mx-3.5 mt-3 rounded-[20px] bg-surface-2 p-3.5 shadow-[inset_0_0_0_1.5px_var(--negative)]">
          <p className="mb-2.5 text-[13px] font-semibold text-negative">Por que não fechou?</p>
          <div className="flex flex-wrap gap-2" data-testid="motivo-recusa">
            {opcoesRecusa.map((m) => (
              <button key={m.id} type="button" onClick={() => setMotivoId(m.id)}
                className={`inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] transition-colors ${motivoId === m.id ? 'border-negative bg-[color-mix(in_srgb,var(--negative)_12%,transparent)] font-semibold text-negative' : 'border-line bg-surface text-soft hover:border-line-strong hover:text-fg'}`}>
                {m.nome}
              </button>
            ))}
          </div>
          <Campo label="Descrição (opcional)" className="mt-3">
            <textarea value={motivoObs} onChange={(e) => setMotivoObs(e.target.value)} rows={2} placeholder="O que aconteceu"
              className={`${inputCls} h-auto bg-surface py-2`} data-testid="motivo-obs" />
          </Campo>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={pendente} onClick={confirmar} className={`${btn.perigo} ${btn.pequeno}`} data-testid="confirmar-recusa">{pendente ? 'Salvando…' : 'Confirmar recusa'}</button>
            <button type="button" onClick={() => setAlvo(null)} className={acaoBaixa}>Voltar</button>
          </div>
        </div>
      )}

      {encerrado && (
        <div className="mx-3.5 mt-3">
          <button type="button" disabled={pendente} onClick={() => aplicar('chamado', { motivo_id: null, motivo_obs: null })} className={`${btn.secundario} w-full`} data-testid="acao-chamado">
            <RotateCcw size={15} /> Reabrir chamado
          </button>
        </div>
      )}

      {/* ações de baixo */}
      <div className="flex flex-wrap items-center gap-1 px-3.5 pt-2.5">
        {!recusado && (c.status === 'chamado' || c.status === 'agendado' || c.status === 'no_local' || c.status === 'orcamento') && (
          <a href={`/orcamentos?novo=1&chamado=${c.id}`} className={acaoBaixa}><FileText size={15} /> Gerar orçamento</a>
        )}
        {!recusado && !temOs && (c.status === 'chamado' || c.status === 'agendado' || c.status === 'no_local') && (
          <button type="button" className={acaoBaixa} disabled={pendente} data-testid="acao-aguardando-orcamento"
            title="Orçamento já foi mandado e o cliente ainda não respondeu"
            onClick={() => aplicar('orcamento')}><Clock size={15} /> Aguardando resposta</button>
        )}
        {c.status === 'agendado' && <button type="button" className={acaoBaixa} onClick={() => setAlvo('agendado')}><CalendarClock size={15} /> Reagendar</button>}
        {(c.status === 'executado' || temOs) && aoLancarRetorno && (
          <button type="button" className={acaoBaixa} onClick={() => aoLancarRetorno(c.retorno_de ?? c.id)} data-testid="acao-lancar-retorno"><RotateCcw size={15} /> Lançar retorno</button>
        )}
        {c.status === 'chamado' && !recusado && <button type="button" className={acaoBaixa} onClick={() => setAlvo('terceirizado')}><Share2 size={15} /> Terceirizar</button>}
        {!encerrado && c.status !== 'executado' && (
          <button type="button" className={`${acaoBaixa} hover:!text-negative`} onClick={() => setAlvo('cancelado')} data-testid="acao-cancelado"><Ban size={15} /> Cancelar</button>
        )}
        {!temOs && c.status !== 'executado' && outrasBases.length > 0 && (
          <button type="button" className={acaoBaixa} onClick={() => { setMovendo((v) => !v); setAlvo(null) }} data-testid="acao-mover">
            <ArrowRightLeft size={15} /> Mover para outra base
          </button>
        )}
        {podeExcluir && (
          confirmaExcluir ? (
            <span className="ml-auto flex items-center gap-1">
              <button type="button" className={acaoBaixa} onClick={() => setConfirmaExcluir(false)}>Manter</button>
              <button type="button" disabled={pendente} className={`${btn.perigo} ${btn.pequeno}`}
                onClick={() => start(async () => {
                  const r = await excluirChamado(c.id)
                  if (!r.ok) return setErro(r.erro)
                  toast(`${c.numero} excluído`)
                  aoExcluir()
                  router.refresh()
                })}>Excluir</button>
            </span>
          ) : (
            <button type="button" className="ml-auto grid size-8 place-items-center rounded-full text-faint transition-colors hover:bg-chip hover:text-negative" onClick={() => setConfirmaExcluir(true)} aria-label="Excluir chamado" title="Excluir">
              <Trash2 size={15} />
            </button>
          )
        )}
      </div>

      {movendo && (
        <div className="anim-baixo mx-3.5 mt-2 rounded-[20px] bg-surface-2 p-3.5 shadow-[inset_0_0_0_1px_var(--border)]" data-testid="painel-mover">
          <p className="text-[13px] font-semibold">Lançou na base errada? Mova o chamado</p>
          <p className="mt-0.5 text-[12px] text-soft">Não precisa excluir e lançar de novo: os dados e o agendamento ficam, e ele ganha o número da base nova.</p>
          <Campo label="Base certa" className="mt-3">
            <select value={destino} onChange={(e) => setDestino(e.target.value)} className={`${inputCls} bg-surface`} data-testid="mover-destino">
              <option value="">Escolha…</option>
              {outrasBases.map((b) => <option key={`${b.praca_id}|${b.marca_id}`} value={`${b.praca_id}|${b.marca_id}`}>{b.nome}</option>)}
            </select>
          </Campo>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={pendente || !destino} className={`${btn.tinta} ${btn.pequeno}`} data-testid="mover-confirmar"
              onClick={() => start(async () => {
                setErro(null)
                const [praca_id, marca_id] = destino.split('|')
                const r = await moverChamado(c.id, { praca_id, marca_id })
                if (!r.ok) return setErro(r.erro)
                toast(`Movido para ${outrasBases.find((b) => `${b.praca_id}|${b.marca_id}` === destino)?.nome} · agora ${r.data.numero}`)
                setMovendo(false)
                router.refresh()
              })}>{pendente ? 'Movendo…' : 'Mover'}</button>
            <button type="button" onClick={() => setMovendo(false)} className={acaoBaixa}>Voltar</button>
          </div>
        </div>
      )}

      {(alvo === 'cancelado' || alvo === 'terceirizado' || alvo === 'motivo') && (
        <div className="anim-baixo mx-3.5 mt-2 rounded-[20px] bg-surface-2 p-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
          <p className="mb-3 text-[13px] font-semibold">{alvo === 'motivo' ? 'Por que o chamado parou?' : alvo === 'cancelado' ? 'Cancelar chamado' : 'Passar para parceiro (terceirizado)'}</p>
          <div className="grid grid-cols-2 gap-2.5">
            {alvo === 'terceirizado' && (
              <>
                <Campo label="Parceiro" className="col-span-2"><input value={parceiro} onChange={(e) => setParceiro(e.target.value)} className={`${inputCls} bg-surface`} /></Campo>
                <Campo label="Valor do serviço" dica="Pode preencher depois"><input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="R$" className={`${inputCls} num bg-surface`} /></Campo>
                <Campo label="Nossa parte (%)"><input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="numeric" className={`${inputCls} num bg-surface`} /></Campo>
              </>
            )}
            <Campo label="Motivo" className="col-span-2">
              <select value={motivoId} onChange={(e) => setMotivoId(e.target.value)} className={`${inputCls} bg-surface`}>
                <option value="">{alvo === 'cancelado' ? 'Escolha…' : '—'}</option>
                {motivosDe(alvo === 'motivo' ? 'chamado' : alvo).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Detalhe (opcional)" className="col-span-2"><input value={motivoObs} onChange={(e) => setMotivoObs(e.target.value)} className={`${inputCls} bg-surface`} /></Campo>
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={pendente} onClick={confirmar} className={`${btn.tinta} ${btn.pequeno}`} data-testid="confirmar-acao">{pendente ? 'Salvando…' : 'Confirmar'}</button>
            <button type="button" onClick={() => setAlvo(null)} className={acaoBaixa}>Voltar</button>
          </div>
        </div>
      )}
      {erro && <p className="mx-3.5 mt-2 rounded-2xl bg-[color-mix(in_srgb,var(--negative)_10%,transparent)] px-3.5 py-2.5 text-[13px] text-negative" role="alert">{erro}</p>}
    </>
  )

  function formAgenda() {
    return (
      <div className="anim-aparece mt-3">
        <div className="grid grid-cols-2 gap-2.5">
          <Campo label="Data"><input type="date" value={agData} onChange={(e) => setAgData(e.target.value)} className={`${inputCls} bg-surface`} /></Campo>
          <Campo label="Hora"><input type="time" value={agHora} onChange={(e) => setAgHora(e.target.value)} className={`${inputCls} bg-surface`} /></Campo>
        </div>
        <p className="mb-1.5 mt-3 text-[12px] font-medium text-soft">Técnico</p>
        <div className="flex flex-wrap gap-1.5">
          {[{ id: '', nome: 'A definir' }, ...tecnicos].map((t) => (
            <button key={t.id || 'nenhum'} type="button" onClick={() => setTecnicoId(t.id)}
              className={`h-8 rounded-full px-3 text-[12.5px] transition-colors ${tecnicoId === t.id ? 'bg-ink font-semibold text-on-ink' : 'bg-surface text-soft shadow-[0_0_0_1px_var(--border)] hover:text-fg'}`}>
              {t.nome}
            </button>
          ))}
        </div>
        <div className="mt-3.5 flex gap-2">
          <button type="button" disabled={pendente} onClick={confirmar} className={`${btn.primario} flex-1`} data-testid="confirmar-acao">{pendente ? 'Salvando…' : c.status === 'agendado' ? 'Salvar nova data' : 'Agendar'}</button>
          <button type="button" onClick={() => setAlvo(null)} className={btn.fantasma}>Voltar</button>
        </div>
      </div>
    )
  }
}

export const corStatus = (s: StatusChamado) => ({ '--st': `var(--st-${s})` }) as CSSProperties
