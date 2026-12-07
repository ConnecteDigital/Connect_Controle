'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle2, FileText, Plus, Send, Sparkles, X } from 'lucide-react'
import Link from 'next/link'
import { salvarOrdemServico } from '@/app/actions/chamados'
import { editarCliente } from '@/app/actions/clientes'
import { mascaraCpfCnpj } from '@/lib/domain/documento'
import { descricaoServico } from '@/lib/domain/modelo-texto'
import { formataDinheiro, parseDinheiro } from '@/lib/domain/dinheiro'
import { formataTelefone, linkWhatsappCliente, linkWhatsappCompartilhar } from '@/lib/domain/telefone'
import { linkAssinatura, textoWhatsappAssinatura } from '@/lib/domain/os-link'
import { Campo, btn, inputCls, textareaCls } from '@/components/ui'
import { Gaveta } from '@/components/Gaveta'
import { PeekSecao } from '@/components/peek'
import { FotosChamado } from '@/components/os/FotosChamado'
import { PreencherComIA } from '@/components/chamado/PreencherComIA'
import { normalizaOS, type ContextoOS, type RespostaOS, type SugestaoOS } from '@/lib/domain/ia-os'
import type { Campos } from '@/lib/domain/ia-uso'
import type { OrigemIA } from '@/components/chamado/PreencherComIA'
import type { MetodoPagamento, OrdemServico, OsItem, Servico } from '@/lib/types'

const METODOS: { v: MetodoPagamento; l: string }[] = [
  { v: 'pix', l: 'PIX' }, { v: 'dinheiro', l: 'Dinheiro' }, { v: 'cartao_credito', l: 'Crédito' },
  { v: 'cartao_debito', l: 'Débito' }, { v: 'boleto', l: 'Boleto' },
]
const ROTULO_CAMPO: Record<string, string> = { local: 'Tubulação / local', equipamento: 'Equipamento' }
/** Modelo de texto quando o serviço é cobrado por metro. */
function modeloMetro(modelo: string): string {
  if (modelo.includes('{quantidade}')) return modelo
  const m = modelo.replace(/,?\s*ao custo de \{valor\}\.?/, ' ao custo de {valor_unitario} por metro linear, foram utilizados {quantidade} metros, totalizando {valor}.')
  return m !== modelo ? m : `${modelo} Foram utilizados {quantidade} metros a {valor_unitario} o metro, totalizando {valor}.`
}
const nomeServico = (nome: string) => nome.replace(/\s*\(valor fechado\)\s*/i, '')
const EQUIPAMENTOS = ['Roto Rooter', 'Hidrojateamento', 'Roto Rooter e Hidrojateamento', 'Hidromax', 'Caminhão de sucção']

interface ItemEdit {
  servico_id: string | null
  campos: Record<string, string>
  descricao: string
  manual: boolean
  quantidade: string
  unidade: string
  valor: string
}

export interface ClienteOs {
  id: string | null
  nome: string | null
  telefone: string | null
  endereco: string
  cpf_cnpj: string | null
}

interface Props {
  chamadoId: string
  empresaId: string
  numeroChamado: string
  os: (OrdemServico & { itens: OsItem[] }) | null
  servicos: Servico[]
  tecnicos: { id: string; nome: string }[]
  tecnicoPadrao: string | null
  problema: string | null
  dataPadrao: string
  cliente: ClienteOs
  /** gaveta aberta (controlada pelo painel: botão "Aprovado") */
  aberto: boolean
  aoMudarAberto: (v: boolean) => void
}

const virgula = (n: number | string) => String(n).replace('.', ',')

/**
 * Ordem de serviço do chamado aprovado. Abre já com o serviço puxado do
 * "o que entupiu"; tem taxa, equipe, CPF/CNPJ do cliente e os dados de
 * pagamento como no documento do sistema antigo.
 */
/** linha de pagamento no formulário (valor como texto) */
type LinhaPag = { metodo: MetodoPagamento; valor: string; parcelas: number; pendente: boolean; vencimento: string; data?: string }

export function OsEditor(p: Props) {
  const router = useRouter()
  const { aberto, aoMudarAberto: setAberto } = p
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)

  const num = (s: string) => parseDinheiro(s) ?? 0
  const qtd = (s: string) => Number(s.replace(',', '.')) || 0

  function textoAuto(i: ItemEdit): string {
    const sv = p.servicos.find((s) => s.id === i.servico_id)
    if (!sv) return i.descricao
    const modelo = i.unidade === 'M' && sv.modelo_texto ? modeloMetro(sv.modelo_texto) : sv.modelo_texto
    return descricaoServico(modelo, sv.nome, i.campos, qtd(i.quantidade), num(i.valor), i.unidade)
  }
  const catalogo = p.servicos.filter((s) => !/por metro/i.test(s.nome))
  function novoItem(sv: Servico): ItemEdit {
    const campos = Object.fromEntries(sv.campos.map((c) => [c, c === 'local' ? (p.problema ?? '').toLowerCase() : c === 'equipamento' ? 'Roto Rooter' : '']))
    const n: ItemEdit = { servico_id: sv.id, campos, descricao: '', manual: false, quantidade: '1', unidade: sv.unidade,
      valor: sv.valor_padrao ? virgula(sv.valor_padrao) : '' }
    n.descricao = textoAuto(n)
    return n
  }

  // OS nova: já começa com o serviço do "o que entupiu"
  const [itens, setItens] = useState<ItemEdit[]>(() => {
    if (p.os) {
      return p.os.itens.map((i) => ({ servico_id: i.servico_id, campos: {}, descricao: i.descricao, manual: true,
        quantidade: virgula(i.quantidade), unidade: i.unidade, valor: virgula(i.valor_unitario) }))
    }
    const padrao = p.servicos.find((s) => /^desobstru/i.test(s.nome) && !/por metro/i.test(s.nome)) ?? p.servicos[0]
    return padrao ? [novoItem(padrao)] : []
  })
  const [data, setData] = useState(p.os?.data_execucao ?? p.dataPadrao)
  const [tecnicoId, setTecnicoId] = useState(p.os?.tecnico_id ?? p.tecnicoPadrao ?? '')
  const [equipe, setEquipe] = useState(p.os?.equipe ?? '')
  const [desconto, setDesconto] = useState(p.os?.desconto ? virgula(p.os.desconto) : '')
  const [pagamentos, setPagamentos] = useState<LinhaPag[]>(
    p.os?.pagamentos.map((x) => ({ ...x, valor: virgula(x.valor), parcelas: x.parcelas ?? 1, pendente: !!x.pendente, vencimento: x.vencimento ?? '' })) ?? [],
  )
  const [dadosPagamento, setDadosPagamento] = useState(p.os?.dados_pagamento ?? '')
  const [garantia, setGarantia] = useState(p.os?.garantia ?? '90 dias')
  const [cpf, setCpf] = useState(p.cliente.cpf_cnpj ?? '')

  // IA: áudio/mensagem do técnico (grupo do WhatsApp) → serviços, valores e pagamento
  const contextoIA: ContextoOS = {
    servicos: catalogo.map((s) => ({ nome: nomeServico(s.nome), campos: s.campos })),
    tecnicos: p.tecnicos.map((t) => t.nome),
    equipamentos: EQUIPAMENTOS,
    problema: p.problema,
    cliente: p.cliente.nome,
    dataPrevista: p.dataPadrao,
  }
  const [ia, setIa] = useState<SugestaoOS | null>(null)
  // uso da IA: a OS logo depois da IA x o que foi salvo
  const usoIa = useRef<{ id: string; sugerido: Campos | null } | null>(null)
  const capturarIa = useRef(false)
  function camposDaOs(): Campos {
    const din = (v: number) => formataDinheiro(v)
    const servicos = itens.map((i) => {
      const nome = i.servico_id ? p.servicos.find((x) => x.id === i.servico_id)?.nome ?? i.descricao : i.descricao
      const extras = Object.values(i.campos).filter(Boolean).join(', ')
      return `${nome}${extras ? ` (${extras})` : ''} ${i.quantidade || '?'} ${i.unidade} ${din(num(i.valor))}`
    }).sort().join('; ')
    const pags = pagamentos.filter((x) => num(x.valor) > 0)
      .map((x) => `${METODOS.find((m) => m.v === x.metodo)?.l ?? x.metodo} ${din(num(x.valor))}${x.metodo === 'cartao_credito' ? ` ${x.parcelas || 1}x` : ''}${x.pendente ? ` a receber ${x.vencimento}` : ''}`)
      .sort().join('; ')
    return {
      servicos: servicos || null, total: din(Math.max(itens.reduce((t, i) => t + qtd(i.quantidade) * num(i.valor), 0) - num(desconto), 0)), desconto: num(desconto) ? din(num(desconto)) : null,
      data: data || null, tecnico: p.tecnicos.find((t) => t.id === tecnicoId)?.nome ?? null,
      equipe: equipe.split(',').map((x) => x.trim()).filter(Boolean).sort().join(', ') || null,
      pagamentos: pags || null, garantia: garantia.trim() || null, obs_pagamento: dadosPagamento.trim() || null,
    }
  }
  useEffect(() => {
    if (!capturarIa.current) return
    if (usoIa.current) usoIa.current.sugerido = camposDaOs()
    capturarIa.current = false
  })
  function aplicarIA(r: RespostaOS, _origem: OrigemIA, usoId: string | null) {
    usoIa.current = usoId ? { id: usoId, sugerido: null } : null
    capturarIa.current = true
    const s = normalizaOS(r, { servicos: catalogo, tecnicos: p.tecnicos, equipamentos: EQUIPAMENTOS })
    setIa(s)
    if (s.itens.length) {
      setItens(s.itens.map((x) => {
        const sv = x.servicoId ? p.servicos.find((y) => y.id === x.servicoId) : null
        if (!sv) {
          return { servico_id: null, campos: {}, descricao: x.descricao ?? '', manual: true,
            quantidade: x.porMetro && x.metros ? virgula(x.metros) : '1', unidade: x.porMetro ? 'M' : 'UN', valor: x.valor ? virgula(x.valor) : '' }
        }
        const base = novoItem(sv)
        const campos = { ...base.campos }
        if (x.local && 'local' in campos) campos.local = x.local.toLowerCase()
        if (x.equipamento && 'equipamento' in campos) campos.equipamento = x.equipamento
        const n: ItemEdit = { ...base, campos, unidade: x.porMetro ? 'M' : base.unidade,
          quantidade: x.porMetro ? (x.metros ? virgula(x.metros) : '') : '1', valor: x.valor ? virgula(x.valor) : base.valor }
        n.descricao = textoAuto(n)
        return n
      }))
    }
    if (s.data) setData(s.data)
    if (s.tecnicoId) setTecnicoId(s.tecnicoId)
    if (s.equipe.length) setEquipe(s.equipe.join(', '))
    if (s.desconto) setDesconto(virgula(s.desconto))
    if (s.pagamentos.length) setPagamentos(s.pagamentos.map((x) => ({ ...x, valor: virgula(x.valor) })))
    if (s.garantia) setGarantia(s.garantia)
    if (s.obsPagamento) setDadosPagamento(s.obsPagamento)
  }

  const subtotal = itens.reduce((s, i) => s + qtd(i.quantidade) * num(i.valor), 0)
  const total = Math.max(subtotal - num(desconto), 0)
  // lançado = pago agora + a receber; o botão "+ Pix R$ …" completa o que falta lançar
  const pago = pagamentos.reduce((s, x) => s + num(x.valor), 0)
  const aReceber = pagamentos.filter((x) => x.pendente).reduce((s, x) => s + num(x.valor), 0)
  const mudaPag = (k: number, mud: Partial<LinhaPag>) => setPagamentos((l) => l.map((y, j) => j === k ? { ...y, ...mud } : y))

  function atualizar(idx: number, mud: Partial<ItemEdit>) {
    setItens((lista) => lista.map((i, k) => {
      if (k !== idx) return i
      const n = { ...i, ...mud }
      if (!n.manual) n.descricao = textoAuto(n)
      return n
    }))
  }
  function adicionar(servicoId: string) {
    const sv = p.servicos.find((s) => s.id === servicoId)
    if (sv) setItens((l) => [...l, novoItem(sv)])
  }
  function adicionarTaxa() {
    setItens((l) => [...l, { servico_id: null, campos: {}, descricao: 'Taxa de visita técnica / deslocamento', manual: true, quantidade: '1', unidade: 'UN', valor: '' }])
  }
  const outros = p.tecnicos.filter((t) => t.id !== tecnicoId)
  const naEquipe = (nome: string) => equipe.split(',').map((x) => x.trim()).filter(Boolean).includes(nome)
  function alternarEquipe(nome: string) {
    // sem responsável ainda: o primeiro que ela toca é o técnico responsável (não vai para a equipe)
    const tec = p.tecnicos.find((t) => t.nome === nome)
    if (!tecnicoId && tec) { setTecnicoId(tec.id); return }
    const lista = equipe.split(',').map((x) => x.trim()).filter(Boolean)
    setEquipe((naEquipe(nome) ? lista.filter((x) => x !== nome) : [...lista, nome]).join(', '))
  }

  function salvar() {
    setErro(null)
    if (!itens.length) return setErro('Adicione pelo menos um serviço.')
    if (itens.some((i) => !(num(i.valor) > 0) && !/taxa/i.test(i.descricao))) return setErro('Informe o valor de cada serviço.')
    if (pagamentos.some((x) => x.pendente && num(x.valor) > 0 && !x.vencimento)) return setErro('Informe a data de vencimento da parte a receber.')
    // técnico escrito só na equipe ("Leonardo", "Técnico Mayck"): vira o responsável
    let tecFinal = tecnicoId
    let equipeFinal = equipe.trim()
    if (!tecFinal && equipeFinal) {
      const nomes = equipeFinal.split(',').map((x) => x.trim()).filter(Boolean)
      const limpa = (x: string) => x.replace(/^t[eé]cnico\s+/i, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
      const achou = p.tecnicos.find((t) => limpa(t.nome) === limpa(nomes[0]))
      if (achou) {
        tecFinal = achou.id
        equipeFinal = nomes.slice(1).join(', ')
        setTecnicoId(achou.id)
        setEquipe(equipeFinal)
      }
    }
    if (!tecFinal) return setErro('Escolha o técnico responsável (sem ele a OS fica "sem técnico" e sem comissão). Se ele não aparece na lista, o gestor ativa em Técnicos.')
    start(async () => {
      if (p.cliente.id && cpf.trim() !== (p.cliente.cpf_cnpj ?? '')) {
        const rc = await editarCliente(p.cliente.id, { cpf_cnpj: cpf.trim() || null })
        if (!rc.ok) return setErro(rc.erro)
      }
      const r = await salvarOrdemServico({
        chamado_id: p.chamadoId,
        data_execucao: data,
        tecnico_id: tecFinal || null,
        equipe: equipeFinal || null,
        desconto: num(desconto),
        pagamentos: pagamentos.filter((x) => num(x.valor) > 0).map((x) => ({
          metodo: x.metodo, valor: num(x.valor),
          ...(x.metodo === 'cartao_credito' ? { parcelas: x.parcelas || 1 } : {}),
          ...(x.data ? { data: x.data } : {}),
          ...(x.pendente ? { pendente: true, vencimento: x.vencimento } : {}),
        })),
        dados_pagamento: dadosPagamento.trim() || null,
        garantia: garantia || null,
        itens: itens.map((i) => ({ servico_id: i.servico_id, descricao: i.descricao, quantidade: qtd(i.quantidade), unidade: i.unidade, valor_unitario: num(i.valor) })),
      }, usoIa.current ? { id: usoIa.current.id, sugerido: usoIa.current.sugerido, final: camposDaOs() } : null)
      if (!r.ok) setErro(r.erro)
      else {
        setAberto(false)
        // OS finalizada: abre a OS pronta (resumo, compartilhar, baixar PDF)
        if (!p.os) router.push(`/os/${r.data.id}/imprimir?nova=1`)
        else router.refresh()
      }
    })
  }

  return (
    <>
      {p.os && (
        <PeekSecao titulo={`Ordem de serviço · ${p.os.numero}`}
          acao={<button type="button" className={`${btn.secundario} ${btn.pequeno}`} onClick={() => setAberto(true)} data-testid="abrir-os">Editar</button>}>
          <div className="px-[22px] pb-4 text-[13px]" id="os">
            {p.os.itens.map((i) => (
              <div key={i.id} className="flex justify-between gap-3 py-1"><span className="min-w-0 text-soft">{i.descricao}</span><b className="num shrink-0 font-semibold">{formataDinheiro(i.total)}</b></div>
            ))}
            <div className="mt-2 flex items-center justify-between rounded-2xl bg-surface-2 px-3.5 py-2.5">
              <span className={`text-[12.5px] ${p.os.status_pagamento === 'pago' ? 'text-positive' : 'text-warning'}`}>
                {p.os.status_pagamento === 'pago' ? 'Pago' : p.os.status_pagamento === 'parcial' ? `Parcial · ${formataDinheiro(p.os.valor_pago)}` : 'Pagamento pendente'}
              </span>
              <b className="num font-display text-[18px] font-bold tracking-[-0.02em]" data-testid="os-total">{formataDinheiro(p.os.total)}</b>
            </div>
            {p.os.assinado_em ? (
              <p className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-positive">
                <CheckCircle2 size={14} /> Assinada pelo cliente{p.os.assinado_nome ? ` (${p.os.assinado_nome})` : ''} em {new Date(p.os.assinado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={`/os/${p.os.id}/imprimir`} className={`${btn.secundario} flex-1`}><FileText size={15} /> Ver / baixar PDF</Link>
              {p.os.token_publico && !p.os.assinado_em && (
                <a target="_blank" rel="noopener" className={`${btn.primario} flex-1`}
                  href={(p.cliente.telefone && linkWhatsappCliente(p.cliente.telefone, textoWhatsappAssinatura(p.os.numero, linkAssinatura(p.os.token_publico))))
                    || linkWhatsappCompartilhar(textoWhatsappAssinatura(p.os.numero, linkAssinatura(p.os.token_publico)))}>
                  <Send size={15} /> Enviar ao cliente
                </a>
              )}
            </div>
            <div className="mt-3"><FotosChamado empresaId={p.empresaId} chamadoId={p.chamadoId} compacto /></div>
          </div>
        </PeekSecao>
      )}

      <Gaveta aberta={aberto} aoFechar={() => setAberto(false)} largura="max-w-[820px]"
        titulo={p.os ? `Ordem de serviço ${p.os.numero}` : 'Serviço aprovado · nova OS'}
        sub={<span className="num">{p.numeroChamado} · a descrição de cada serviço sai sozinha (dá para ajustar)</span>}
        rodape={
          <div className="flex flex-wrap items-center gap-3">
            <div className="mr-auto flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[12.5px] text-soft">
              <span>Total <b className="num font-display text-[20px] font-bold tracking-[-0.02em] text-fg">{formataDinheiro(total)}</b></span>
              <span>Pago <b className="num text-fg">{formataDinheiro(pago)}</b></span>
              {pago < total && <span className="text-warning">falta {formataDinheiro(total - pago)}</span>}
            </div>
            <button type="button" onClick={() => setAberto(false)} className={btn.fantasma}>Fechar</button>
            <button type="button" disabled={pendente} onClick={salvar} className={btn.primario} data-testid="salvar-os">
              {pendente ? 'Salvando…' : p.os ? 'Salvar OS' : 'Finalizar OS'}
            </button>
          </div>
        }>
        <div className="flex flex-col gap-5 p-6">
          <PreencherComIA<RespostaOS> endpoint="/api/ia/os" contexto={contextoIA} aoPreencher={aplicarIA} arquivos variante="cartao"
            textos={{
              gravando: 'Fale o que foi feito, metros, valor, como o cliente pagou, quem foi o técnico e a equipe.',
              colar: 'Cole aqui a mensagem que o técnico mandou no grupo…',
              botaoColar: 'Colar mensagem',
            }} />
          {ia && (
            <div className="rounded-2xl bg-surface-2 p-3.5 text-[13px] shadow-[inset_0_0_0_1px_var(--border)]" data-testid="ia-resultado">
              <div className="flex items-start gap-2">
                <Sparkles size={15} className="mt-0.5 shrink-0 text-primary-ink" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{ia.preenchidos ? 'A IA preencheu a OS. Confira serviços, valores e pagamento antes de finalizar.' : 'A IA não achou dados de serviço nisso.'}</p>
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
          {/* cliente (como no topo do documento) */}
          <section className="grid gap-3 rounded-[20px] bg-surface-2 p-4 shadow-[inset_0_0_0_1px_var(--border)] sm:grid-cols-[minmax(0,1fr)_220px]">
            <div className="min-w-0 text-[13px]">
              <p className="text-[11.5px] font-medium text-faint">Cliente</p>
              <p className="font-semibold">{p.cliente.nome || 'Sem nome'}</p>
              <p className="num text-soft">{formataTelefone(p.cliente.telefone) || 'sem telefone'}</p>
              <p className="text-soft">{p.cliente.endereco || 'sem endereço'}</p>
            </div>
            <Campo label="CPF / CNPJ do cliente" dica={p.cliente.id ? 'fica salvo na ficha do cliente' : 'cliente sem ficha: não será salvo'}>
              <input value={cpf} onChange={(e) => setCpf(mascaraCpfCnpj(e.target.value))} inputMode="numeric" placeholder="opcional" className={`${inputCls} num bg-surface`} />
            </Campo>
          </section>

          {/* serviços */}
          <section className="flex flex-col gap-3">
            <p className="font-display text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Serviços</p>
            {itens.map((i, idx) => {
              const sv = p.servicos.find((s) => s.id === i.servico_id)
              return (
                <div key={idx} className="rounded-[20px] bg-surface-2 p-4 shadow-[inset_0_0_0_1px_var(--border)]">
                  <div className="mb-3 flex items-center justify-between gap-2 text-[13.5px] font-semibold">
                    <select value={i.servico_id ?? ''} aria-label="Tipo de serviço"
                      onChange={(e) => {
                        const nv = p.servicos.find((s) => s.id === e.target.value)
                        if (nv) setItens((l) => l.map((x, k) => (k === idx ? { ...novoItem(nv), valor: x.valor, quantidade: nv.unidade === x.unidade ? x.quantidade : '1' } : x)))
                        else atualizar(idx, { servico_id: null, manual: true, campos: {} })
                      }}
                      className="min-w-0 flex-1 rounded-full bg-transparent py-1 font-semibold outline-none">
                      {catalogo.map((s) => <option key={s.id} value={s.id}>{nomeServico(s.nome)}</option>)}
                      {sv && !catalogo.includes(sv) && <option value={sv.id}>{nomeServico(sv.nome)}</option>}
                      <option value="">{sv ? 'Item livre' : (i.descricao.startsWith('Taxa') ? 'Taxa' : 'Item livre')}</option>
                    </select>
                    <button type="button" aria-label="Remover serviço" className="grid size-7 place-items-center rounded-full text-faint hover:bg-chip hover:text-negative" onClick={() => setItens((l) => l.filter((_, k) => k !== idx))}><X size={14} /></button>
                  </div>
                  <div className="mb-3 inline-flex rounded-full bg-chip p-[3px]" role="radiogroup" aria-label="Cobrança">
                    {([['UN', 'Valor fechado'], ['M', 'Por metro']] as const).map(([u, l]) => (
                      <button key={u} type="button" role="radio" aria-checked={(i.unidade === 'M') === (u === 'M')}
                        onClick={() => atualizar(idx, { unidade: u, quantidade: u === 'UN' ? '1' : i.unidade === 'M' ? i.quantidade : '' })}
                        className={`h-8 rounded-full px-3.5 text-[12.5px] transition-colors ${(i.unidade === 'M') === (u === 'M') ? 'bg-surface font-semibold text-fg shadow-[0_1px_2px_rgba(0,0,0,.08)]' : 'text-soft hover:text-fg'}`}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {Object.keys(i.campos).map((c) => (
                      <Campo key={c} label={ROTULO_CAMPO[c] ?? c} className="col-span-2">
                        <input value={i.campos[c]} list={c === 'equipamento' ? 'os-equipamentos' : undefined}
                          onChange={(e) => atualizar(idx, { campos: { ...i.campos, [c]: e.target.value } })} className={`${inputCls} bg-surface`} />
                      </Campo>
                    ))}
                    {i.unidade === 'M' && (
                      <Campo label="Metros">
                        <input value={i.quantidade} inputMode="decimal" placeholder="ex.: 5,4" onChange={(e) => atualizar(idx, { quantidade: e.target.value })} className={`${inputCls} num bg-surface`} />
                      </Campo>
                    )}
                    <Campo label={i.unidade === 'M' ? 'Valor do metro' : 'Valor do serviço'}>
                      <input data-testid="os-valor" value={i.valor} inputMode="decimal" placeholder="R$" onChange={(e) => atualizar(idx, { valor: e.target.value })} className={`${inputCls} num bg-surface`} />
                    </Campo>
                  </div>
                  <Campo label={i.manual ? 'Descrição (editada à mão)' : 'Descrição (montada sozinha)'} className="mt-2">
                    <textarea rows={2} value={i.descricao} onChange={(e) => atualizar(idx, { descricao: e.target.value, manual: true })} className={`${textareaCls} bg-surface`} />
                  </Campo>
                  <p className="num mt-1.5 text-right text-[12.5px] text-soft">{i.quantidade} × {formataDinheiro(num(i.valor))} = <b className="text-fg">{formataDinheiro(qtd(i.quantidade) * num(i.valor))}</b></p>
                </div>
              )
            })}
            <datalist id="os-equipamentos">{EQUIPAMENTOS.map((e) => <option key={e} value={e} />)}</datalist>
            <div className="flex flex-wrap gap-1.5">
              {catalogo.map((s) => (
                <button key={s.id} type="button" onClick={() => adicionar(s.id)} className="inline-flex h-8 items-center gap-1 rounded-full bg-chip px-3 text-[12.5px] text-soft hover:text-fg">
                  <Plus size={13} /> {nomeServico(s.nome)}
                </button>
              ))}
              <button type="button" onClick={adicionarTaxa} className="inline-flex h-8 items-center gap-1 rounded-full bg-chip px-3 text-[12.5px] text-soft hover:text-fg"><Plus size={13} /> Taxa</button>
              <button type="button" className="inline-flex h-8 items-center gap-1 rounded-full bg-chip px-3 text-[12.5px] text-soft hover:text-fg"
                onClick={() => setItens((l) => [...l, { servico_id: null, campos: {}, descricao: '', manual: true, quantidade: '1', unidade: 'UN', valor: '' }])}>
                <Plus size={13} /> Item livre
              </button>
            </div>
          </section>

          {/* execução */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Campo label="Data da execução"><input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputCls} /></Campo>
            <Campo label="Técnico responsável">
              <select value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)} className={inputCls}>
                <option value="">—</option>
                {p.tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Desconto"><input value={desconto} inputMode="decimal" placeholder="R$" onChange={(e) => setDesconto(e.target.value)} className={`${inputCls} num`} /></Campo>
            <Campo label="Garantia"><input value={garantia} onChange={(e) => setGarantia(e.target.value)} placeholder="ex.: 90 dias" className={inputCls} /></Campo>
            <div className="col-span-2 sm:col-span-4">
              <p className="mb-1.5 text-[12px] font-medium text-soft">{tecnicoId ? 'Equipe (também foram)' : 'Quem fez o serviço? Toque no técnico responsável'}</p>
              <div className="flex flex-wrap gap-1.5">
                {outros.map((t) => (
                  <button key={t.id} type="button" onClick={() => alternarEquipe(t.nome)}
                    className={`h-8 rounded-full px-3 text-[12.5px] transition-colors ${naEquipe(t.nome) ? 'bg-ink font-semibold text-on-ink' : 'bg-chip text-soft hover:text-fg'}`}>
                    {t.nome}
                  </button>
                ))}
                <input value={equipe} onChange={(e) => setEquipe(e.target.value)} placeholder="ou escreva (ex.: ajudante Victor)" className={`${inputCls} h-8 w-auto min-w-[200px] flex-1 text-[12.5px]`} />
              </div>
            </div>
          </section>

          {/* pagamento */}
          <section>
            <p className="mb-2 font-display text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Pagamento</p>
            {pagamentos.map((x, k) => (
              <div key={k} className={`mb-2 flex flex-wrap items-center gap-2 ${x.pendente ? 'rounded-2xl bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-2' : ''}`}>
                <select value={x.metodo} onChange={(e) => mudaPag(k, { metodo: e.target.value as MetodoPagamento })} className={`${inputCls} w-36`}>
                  {METODOS.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}
                </select>
                <input value={x.valor} inputMode="decimal" placeholder="R$" onChange={(e) => mudaPag(k, { valor: e.target.value })} className={`${inputCls} num w-36`} />
                {x.metodo === 'cartao_credito' && (
                  <select value={x.parcelas} aria-label="Parcelas" onChange={(e) => mudaPag(k, { parcelas: Number(e.target.value) })} className={`${inputCls} w-24`}>
                    {Array.from({ length: 24 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
                  </select>
                )}
                {/* pago agora × o cliente ainda vai pagar (boleto, PIX ou cartão numa data) */}
                <div className="flex h-10 shrink-0 items-center rounded-full bg-chip p-1 text-[12.5px]" role="radiogroup" aria-label="Situação do pagamento">
                  <button type="button" role="radio" aria-checked={!x.pendente} onClick={() => mudaPag(k, { pendente: false })}
                    className={`h-8 rounded-full px-3 ${!x.pendente ? 'bg-surface font-semibold text-fg shadow-sm' : 'text-soft'}`}>Pago</button>
                  <button type="button" role="radio" aria-checked={x.pendente} onClick={() => mudaPag(k, { pendente: true })}
                    className={`h-8 rounded-full px-3 ${x.pendente ? 'bg-surface font-semibold text-warning shadow-sm' : 'text-soft'}`}>A receber</button>
                </div>
                {x.pendente && (
                  <label className="flex items-center gap-1.5 text-[12px] text-soft">vence em
                    <input type="date" value={x.vencimento} aria-label="Vencimento" onChange={(e) => mudaPag(k, { vencimento: e.target.value })} className={`${inputCls} num w-40`} />
                  </label>
                )}
                <button type="button" aria-label="Remover pagamento" className="grid size-10 shrink-0 place-items-center rounded-full text-faint hover:bg-chip hover:text-negative" onClick={() => setPagamentos((l) => l.filter((_, j) => j !== k))}><X size={14} /></button>
              </div>
            ))}
            {aReceber > 0 && (
              <p className="mb-2 text-[12px] text-soft">
                Pago agora <b className="num text-fg">{formataDinheiro(pago - aReceber)}</b> · a receber <b className="num text-warning">{formataDinheiro(aReceber)}</b>
                {' '}— a OS fica como pagamento parcial até o financeiro registrar o recebimento.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {METODOS.map((m) => (
                <button key={m.v} type="button" className={`${btn.secundario} ${btn.pequeno}`} data-testid={`pagar-${m.v}`}
                  onClick={() => setPagamentos((l) => [...l, { metodo: m.v, valor: Math.max(total - pago, 0).toFixed(2).replace('.', ','), parcelas: 1, pendente: false, vencimento: '' }])}>
                  + {m.l}{total - pago > 0 ? ` ${formataDinheiro(total - pago)}` : ''}
                </button>
              ))}
            </div>
            <Campo label="Observação do pagamento (opcional — a forma, as parcelas e o valor já saem no documento)" className="mt-3">
              <input value={dadosPagamento} onChange={(e) => setDadosPagamento(e.target.value)} placeholder="ex.: PIX feito em 30/11/2026" className={inputCls} />
            </Campo>
          </section>

          <section>
            <p className="mb-2 font-display text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Fotos</p>
            <p className="mb-2.5 text-[12.5px] text-soft">Foto do serviço que o técnico mandou, comprovante do cartão…</p>
            <FotosChamado empresaId={p.empresaId} chamadoId={p.chamadoId} />
          </section>

          {erro && <p className="rounded-2xl bg-[color-mix(in_srgb,var(--negative)_10%,transparent)] px-3.5 py-2.5 text-[13px] text-negative" role="alert">{erro}</p>}
        </div>
      </Gaveta>
    </>
  )
}
