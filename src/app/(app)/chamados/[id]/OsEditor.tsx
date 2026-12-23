'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle2, FileText, Send, Sparkles, X } from 'lucide-react'
import Link from 'next/link'
import { salvarOrdemServico } from '@/app/actions/chamados'
import { editarCliente } from '@/app/actions/clientes'
import { documentoValido, mascaraCpfCnpj } from '@/lib/domain/documento'
import { formataDinheiro, parseDinheiro } from '@/lib/domain/dinheiro'
import { hojeSP } from '@/lib/domain/periodo'
import { formataTelefone, linkWhatsappCliente, linkWhatsappCompartilhar } from '@/lib/domain/telefone'
import { linkAssinatura, textoWhatsappAssinatura } from '@/lib/domain/os-link'
import { Campo, btn, inputCls } from '@/components/ui'
import { EscolhaTecnicos } from '@/components/chamado/EscolhaTecnicos'
import { ehTerceiros, liquidoTerceirizado, listaTecnicos } from '@/lib/domain/tecnicos'
import { Gaveta } from '@/components/Gaveta'
import { PeekSecao } from '@/components/peek'
import { FotosChamado } from '@/components/os/FotosChamado'
import { PreencherComIA } from '@/components/chamado/PreencherComIA'
import { EQUIPAMENTOS, ItensServico, catalogoServicos, itemSalvo, nomeServico, novoItemServico, textoDoItem, virgula, type ItemServico } from '@/components/os/ItensServico'
import { normalizaOS, type ContextoOS, type RespostaOS, type SugestaoOS } from '@/lib/domain/ia-os'
import type { Campos } from '@/lib/domain/ia-uso'
import type { OrigemIA } from '@/components/chamado/PreencherComIA'
import type { MetodoPagamento, OrdemServico, OsItem, Servico } from '@/lib/types'

const METODOS: { v: MetodoPagamento; l: string }[] = [
  { v: 'pix', l: 'PIX' }, { v: 'dinheiro', l: 'Dinheiro' }, { v: 'cartao_credito', l: 'Crédito' },
  { v: 'cartao_debito', l: 'Débito' }, { v: 'boleto', l: 'Boleto' }, { v: 'link_pagamento', l: 'Link de pagamento' },
]
/** link de pagamento: cartão de crédito em até 12x */
const MAX_PARCELAS_LINK = 12
type ItemEdit = ItemServico
/** prazos de garantia mais usados (outro prazo: texto livre, ex.: "120 dias", "6 meses") */
const GARANTIAS = ['Sem garantia', '30 dias', '60 dias', '90 dias']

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
  /** segundo técnico do chamado (serviço dividido) */
  tecnico2Padrao?: string | null
  problema: string | null
  dataPadrao: string
  cliente: ClienteOs
  /** gaveta aberta (controlada pelo painel: botão "Aprovado") */
  aberto: boolean
  aoMudarAberto: (v: boolean) => void
}


/**
 * Ordem de serviço do chamado aprovado. Abre já com o serviço puxado do
 * "o que entupiu"; tem taxa, equipe, CPF/CNPJ do cliente e os dados de
 * pagamento como no documento do sistema antigo.
 */
/** linha de pagamento no formulário (valor como texto) */
type LinhaPag = {
  metodo: MetodoPagamento; valor: string; parcelas: number; pendente: boolean; vencimento: string; data?: string
  /** link de pagamento: teve juros, total cobrado no link e o líquido que entrou (texto) */
  juros: boolean; cobrado: string; liquido: string
}
const LINHA_VAZIA = { juros: false, cobrado: '', liquido: '' }

export function OsEditor(p: Props) {
  const router = useRouter()
  const { aberto, aoMudarAberto: setAberto } = p
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)

  const num = (s: string) => parseDinheiro(s) ?? 0
  const qtd = (s: string) => Number(s.replace(',', '.')) || 0

  const textoAuto = (i: ItemEdit) => textoDoItem(i, p.servicos)
  const catalogo = catalogoServicos(p.servicos)
  const novoItem = (sv: Servico) => novoItemServico(sv, p.servicos, p.problema)

  // OS nova: já começa com o serviço do "o que entupiu"
  const [itens, setItens] = useState<ItemEdit[]>(() => {
    if (p.os) {
      return p.os.itens.map(itemSalvo)
    }
    const padrao = p.servicos.find((s) => /^desobstru/i.test(s.nome) && !/por metro/i.test(s.nome)) ?? p.servicos[0]
    return padrao ? [novoItem(padrao)] : []
  })
  const [data, setData] = useState(p.os?.data_execucao ?? p.dataPadrao)
  // técnicos responsáveis (até 2: com dois, metade do valor pra cada)
  const [tecs, setTecs] = useState<string[]>(() => p.os
    ? listaTecnicos(p.os.tecnico_id, p.os.tecnico2_id)
    : listaTecnicos(p.tecnicoPadrao, p.tecnico2Padrao))
  const tecnicoId = tecs[0] ?? ''
  const tecnico2Id = tecs[1] ?? ''
  const [equipe, setEquipe] = useState(p.os?.equipe ?? '')
  const [desconto, setDesconto] = useState(p.os?.desconto ? virgula(p.os.desconto) : '')
  const [pagamentos, setPagamentos] = useState<LinhaPag[]>(
    p.os?.pagamentos.map((x) => ({
      ...x, valor: virgula(x.valor), parcelas: x.parcelas ?? 1, pendente: !!x.pendente, vencimento: x.vencimento ?? '',
      juros: !!x.juros, cobrado: x.valor_cobrado ? virgula(x.valor_cobrado) : '', liquido: x.valor_liquido ? virgula(x.valor_liquido) : '',
    })) ?? [],
  )
  const [dadosPagamento, setDadosPagamento] = useState(p.os?.dados_pagamento ?? '')
  // garantia: sem padrão, quem lança escolhe em toda OS
  const [garantia, setGarantia] = useState(p.os?.garantia ?? '')
  const [garantiaOutra, setGarantiaOutra] = useState(() => !!p.os?.garantia && !GARANTIAS.includes(p.os.garantia))
  const [cpf, setCpf] = useState(p.cliente.cpf_cnpj ?? '')
  // serviço terceirizado (técnico "Terceiros"): quem fez, repasse e aluguel de máquina
  const [terceiroNome, setTerceiroNome] = useState(p.os?.terceiro_nome ?? '')
  const [terceiroValor, setTerceiroValor] = useState(p.os?.terceiro_valor ? virgula(p.os.terceiro_valor) : '')
  const [aluguel, setAluguel] = useState(p.os?.aluguel_maquina ? virgula(p.os.aluguel_maquina) : '')
  const terceirizado = tecs.some((id) => ehTerceiros(p.tecnicos.find((t) => t.id === id)?.nome))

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
      .map((x) => `${METODOS.find((m) => m.v === x.metodo)?.l ?? x.metodo} ${din(num(x.valor))}${x.metodo === 'cartao_credito' || x.metodo === 'link_pagamento' ? ` ${x.parcelas || 1}x` : ''}${x.pendente ? ` a receber ${x.vencimento}` : ''}`)
      .sort().join('; ')
    return {
      servicos: servicos || null, total: din(Math.max(itens.reduce((t, i) => t + qtd(i.quantidade) * num(i.valor), 0) - num(desconto), 0)), desconto: num(desconto) ? din(num(desconto)) : null,
      data: data || null, tecnico: p.tecnicos.find((t) => t.id === tecnicoId)?.nome ?? null,
      dividido: p.tecnicos.find((t) => t.id === tecnico2Id)?.nome ?? null,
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
    if (s.tecnicoId) setTecs((t) => (t.includes(s.tecnicoId!) ? t : [s.tecnicoId!]))
    if (s.equipe.length) setEquipe(s.equipe.join(', '))
    if (s.desconto) setDesconto(virgula(s.desconto))
    if (s.pagamentos.length) setPagamentos(s.pagamentos.map((x) => ({ ...x, ...LINHA_VAZIA, valor: virgula(x.valor) })))
    if (s.garantia) {
      setGarantia(s.garantia)
      setGarantiaOutra(!GARANTIAS.includes(s.garantia))
    }
    if (s.obsPagamento) setDadosPagamento(s.obsPagamento)
  }

  const subtotal = itens.reduce((s, i) => s + qtd(i.quantidade) * num(i.valor), 0)
  const total = Math.max(subtotal - num(desconto), 0)
  // lançado = pago agora + a receber; o botão "+ Pix R$ …" completa o que falta lançar
  const pago = pagamentos.reduce((s, x) => s + num(x.valor), 0)
  const aReceber = pagamentos.filter((x) => x.pendente).reduce((s, x) => s + num(x.valor), 0)
  const liquido = liquidoTerceirizado(total, num(terceiroValor), num(aluguel))
  // o que passa pelo caixa da empresa (terceirizado: só o líquido)
  const alvo = terceirizado ? Math.max(liquido, 0) : total
  const mudaPag = (k: number, mud: Partial<LinhaPag>) => setPagamentos((l) => l.map((y, j) => j === k ? { ...y, ...mud } : y))

  function salvar() {
    setErro(null)
    if (!itens.length) return setErro('Adicione pelo menos um serviço.')
    // serviço sem valor (cortesia, retorno, garantia) vale: só precisa estar escrito 0
    if (itens.some((i) => !i.valor.trim() && !/taxa/i.test(i.descricao))) return setErro('Informe o valor de cada serviço. Se foi sem custo, coloque 0.')
    if (!garantia.trim()) return setErro('Escolha a garantia do serviço (ou "Sem garantia").')
    if (pagamentos.some((x) => x.pendente && num(x.valor) > 0 && !x.vencimento)) return setErro('Informe a data de vencimento da parte a receber.')
    if (pagamentos.some((x) => !x.pendente && x.data && x.data > hojeSP())) return setErro('A data em que foi pago não pode ser depois de hoje. Se ainda vai pagar, marque "A receber".')
    for (const x of pagamentos.filter((y) => y.metodo === 'link_pagamento' && num(y.valor) > 0)) {
      const cobrado = num(x.cobrado) || num(x.valor)
      if (x.juros && num(x.cobrado) > 0 && num(x.cobrado) < num(x.valor)) return setErro('No link com juros, o valor cobrado no cartão não pode ser menor que o valor do serviço.')
      if (num(x.liquido) > cobrado + 0.005) return setErro('O valor líquido do link não pode ser maior que o valor cobrado no cartão.')
    }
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
        setTecs([achou.id])
        setEquipe(equipeFinal)
      }
    }
    if (terceirizado && num(terceiroValor) + num(aluguel) > total) return setErro('O que ficou com o terceiro mais o aluguel passa do valor do serviço. Confira os valores.')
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
        tecnico2_id: tecFinal === tecnicoId && tecnico2Id ? tecnico2Id : null,
        equipe: equipeFinal || null,
        desconto: num(desconto),
        pagamentos: pagamentos.filter((x) => num(x.valor) > 0).map((x) => ({
          metodo: x.metodo, valor: num(x.valor),
          ...(x.metodo === 'cartao_credito' ? { parcelas: x.parcelas || 1 } : {}),
          ...(x.metodo === 'link_pagamento' ? {
            parcelas: Math.min(x.parcelas || 1, MAX_PARCELAS_LINK), juros: x.juros,
            ...(num(x.cobrado) > 0 ? { valor_cobrado: num(x.cobrado) } : {}),
            ...(num(x.liquido) > 0 ? { valor_liquido: num(x.liquido) } : {}),
          } : {}),
          ...(x.data ? { data: x.data } : {}),
          ...(x.pendente ? { pendente: true, vencimento: x.vencimento } : {}),
        })),
        dados_pagamento: dadosPagamento.trim() || null,
        garantia: garantia.trim() || null,
        terceiro_nome: terceirizado ? terceiroNome.trim() || null : null,
        terceiro_valor: terceirizado && num(terceiroValor) > 0 ? num(terceiroValor) : null,
        aluguel_maquina: terceirizado && num(aluguel) > 0 ? num(aluguel) : null,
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
            {(p.os.terceiro_valor != null || p.os.aluguel_maquina != null) && (
              <div className="mt-2 rounded-2xl px-3.5 py-2.5 text-[12.5px] shadow-[inset_0_0_0_1px_var(--border)]" data-testid="os-terceirizado">
                <p className="mb-1 font-medium text-soft">Terceirizado{p.os.terceiro_nome ? ` · ${p.os.terceiro_nome}` : ''}</p>
                {p.os.desconto > 0 && <div className="flex justify-between"><span className="text-soft">Desconto</span><span className="num">{formataDinheiro(p.os.desconto)}</span></div>}
                {p.os.terceiro_valor != null && <div className="flex justify-between"><span className="text-soft">Ficou com o terceiro</span><span className="num">{formataDinheiro(p.os.terceiro_valor)}</span></div>}
                {p.os.aluguel_maquina != null && <div className="flex justify-between"><span className="text-soft">Aluguel de máquina</span><span className="num">{formataDinheiro(p.os.aluguel_maquina)}</span></div>}
                <div className="mt-1 flex justify-between font-semibold"><span>Entrou pra empresa</span><span className="num">{formataDinheiro(liquidoTerceirizado(p.os.total, p.os.terceiro_valor ?? 0, p.os.aluguel_maquina ?? 0))}</span></div>
              </div>
            )}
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
              {/* pago = o que já entrou (a parte "a receber" fica separada) */}
              <span>Pago <b className="num text-fg">{formataDinheiro(pago - aReceber)}</b></span>
              {aReceber > 0 && <span>A receber <b className="num text-warning">{formataDinheiro(aReceber)}</b></span>}
              {terceirizado && <span>Pra empresa <b className="num text-fg">{formataDinheiro(alvo)}</b></span>}
              {pago < alvo && <span className="text-warning">falta {formataDinheiro(alvo - pago)}</span>}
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
              {[11, 14].includes(cpf.replace(/\D/g, '').length) && !documentoValido(cpf) && (
                <span className="mt-1 block text-[11.5px] text-warning">não confere — confira os números (salva assim mesmo)</span>
              )}
            </Campo>
          </section>

          {/* serviços (mesmo bloco do orçamento) */}
          <section className="flex flex-col gap-3">
            <p className="font-display text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Serviços</p>
            <ItensServico itens={itens} setItens={setItens} servicos={p.servicos} problema={p.problema} />
          </section>

          {/* execução */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Campo className="col-span-2 sm:col-span-1" label="Data da execução"><input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputCls} /></Campo>
            <Campo label="Desconto"><input value={desconto} inputMode="decimal" placeholder="R$" onChange={(e) => setDesconto(e.target.value)} className={`${inputCls} num`} /></Campo>
            <div className="col-span-2 sm:col-span-3">
              <p className="mb-1.5 text-[12px] font-medium text-soft">Garantia <span className="font-normal text-faint">· sai assim na OS</span></p>
              <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Garantia" data-testid="os-garantia">
                {GARANTIAS.map((g) => {
                  const sel = !garantiaOutra && garantia === g
                  return (
                    <button key={g} type="button" role="radio" aria-checked={sel}
                      onClick={() => { setGarantiaOutra(false); setGarantia(g) }}
                      className={`h-8 rounded-full px-3 text-[12.5px] transition-colors ${sel ? 'bg-ink font-semibold text-on-ink' : 'bg-chip text-soft hover:text-fg'}`}>{g}</button>
                  )
                })}
                <button type="button" role="radio" aria-checked={garantiaOutra}
                  onClick={() => { if (!garantiaOutra) { setGarantiaOutra(true); setGarantia('') } }}
                  className={`h-8 rounded-full px-3 text-[12.5px] transition-colors ${garantiaOutra ? 'bg-ink font-semibold text-on-ink' : 'bg-chip text-soft hover:text-fg'}`}>Outro prazo</button>
                {garantiaOutra && (
                  <input value={garantia} onChange={(e) => setGarantia(e.target.value)} autoFocus aria-label="Prazo da garantia"
                    placeholder="ex.: 120 dias, 6 meses" className={`${inputCls} h-8 w-48`} />
                )}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-3">
              <p className="mb-1.5 text-[12px] font-medium text-soft">Técnico responsável <span className="font-normal text-faint">· toque em até 2</span></p>
              <EscolhaTecnicos tecnicos={p.tecnicos} valor={tecs} aoMudar={setTecs} testid="os-tecnicos" />
            </div>
            <Campo className="col-span-2 sm:col-span-3" label="Equipe / ajudantes (também foram, sem comissão)">
              <input value={equipe} onChange={(e) => setEquipe(e.target.value)} placeholder="ex.: ajudante Victor" className={inputCls} />
            </Campo>
          </section>

          {terceirizado && (
            <section className="rounded-[20px] bg-surface-2 p-4 shadow-[inset_0_0_0_1px_var(--border)]" data-testid="os-bloco-terceirizado">
              <p className="font-display text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Serviço terceirizado</p>
              <p className="mb-3 mt-0.5 text-[12.5px] text-soft">Só aparece aqui dentro: o cliente não vê esses valores na OS.</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Campo className="col-span-2 sm:col-span-1" label="Quem fez">
                  <input value={terceiroNome} onChange={(e) => setTerceiroNome(e.target.value)} placeholder="nome ou empresa" className={`${inputCls} bg-surface`} />
                </Campo>
                <Campo label="Ficou com o terceiro">
                  <input value={terceiroValor} inputMode="decimal" placeholder="R$" onChange={(e) => setTerceiroValor(e.target.value)} className={`${inputCls} num bg-surface`} data-testid="os-terceiro-valor" />
                </Campo>
                <Campo label="Aluguel de máquina">
                  <input value={aluguel} inputMode="decimal" placeholder="R$" onChange={(e) => setAluguel(e.target.value)} className={`${inputCls} num bg-surface`} data-testid="os-aluguel" />
                </Campo>
              </div>
              <div className="mt-3 flex flex-col gap-1 rounded-2xl bg-surface px-3.5 py-2.5 text-[13px]">
                <div className="flex justify-between"><span className="text-soft">Valor do serviço</span><span className="num">{formataDinheiro(subtotal)}</span></div>
                {num(desconto) > 0 && <div className="flex justify-between"><span className="text-soft">Desconto</span><span className="num">− {formataDinheiro(num(desconto))}</span></div>}
                {num(terceiroValor) > 0 && <div className="flex justify-between"><span className="text-soft">Ficou com o terceiro</span><span className="num">− {formataDinheiro(num(terceiroValor))}</span></div>}
                {num(aluguel) > 0 && <div className="flex justify-between"><span className="text-soft">Aluguel de máquina</span><span className="num">− {formataDinheiro(num(aluguel))}</span></div>}
                <div className={`mt-1 flex justify-between font-semibold ${liquido < 0 ? 'text-negative' : ''}`}>
                  <span>Entrou pra empresa</span><span className="num" data-testid="os-liquido">{formataDinheiro(liquido)}</span>
                </div>
              </div>
            </section>
          )}

          {/* pagamento */}
          <section>
            <p className="mb-2 font-display text-[11.5px] font-semibold uppercase tracking-[0.06em] text-faint">Pagamento</p>
            {pagamentos.map((x, k) => (
              <div key={k} className={`mb-2 flex flex-wrap items-center gap-2 ${x.pendente ? 'rounded-2xl bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] p-2' : ''}`}>
                <select value={x.metodo} onChange={(e) => mudaPag(k, { metodo: e.target.value as MetodoPagamento })} className={`${inputCls} w-36`}>
                  {METODOS.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}
                </select>
                <input value={x.valor} inputMode="decimal" placeholder="R$" onChange={(e) => mudaPag(k, { valor: e.target.value })} className={`${inputCls} num w-36`} />
                {(x.metodo === 'cartao_credito' || x.metodo === 'link_pagamento') && (
                  <select value={Math.min(x.parcelas, x.metodo === 'link_pagamento' ? MAX_PARCELAS_LINK : 24)} aria-label="Parcelas" onChange={(e) => mudaPag(k, { parcelas: Number(e.target.value) })} className={`${inputCls} w-24`}>
                    {Array.from({ length: x.metodo === 'link_pagamento' ? MAX_PARCELAS_LINK : 24 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
                  </select>
                )}
                {/* pago agora × o cliente ainda vai pagar (boleto, PIX ou cartão numa data) */}
                <div className="flex h-10 shrink-0 items-center rounded-full bg-chip p-1 text-[12.5px]" role="radiogroup" aria-label="Situação do pagamento">
                  {/* parcela que era "a receber" e foi paga: já põe a data de hoje (entra no saldo do mês em que foi paga) */}
                  <button type="button" role="radio" aria-checked={!x.pendente} onClick={() => mudaPag(k, { pendente: false, data: x.pendente ? x.data || hojeSP() : x.data })}
                    className={`h-8 rounded-full px-3 ${!x.pendente ? 'bg-surface font-semibold text-fg shadow-sm' : 'text-soft'}`}>Pago</button>
                  <button type="button" role="radio" aria-checked={x.pendente} onClick={() => mudaPag(k, { pendente: true })}
                    className={`h-8 rounded-full px-3 ${x.pendente ? 'bg-surface font-semibold text-warning shadow-sm' : 'text-soft'}`}>A receber</button>
                </div>
                {!x.pendente && (
                  <label className="flex items-center gap-1.5 whitespace-nowrap text-[12px] text-soft" title="Dia em que o dinheiro entrou. Em branco: o dia do serviço.">pago em
                    <input type="date" value={x.data ?? ''} max={hojeSP()} aria-label="Pago em" data-testid="pago-em"
                      onChange={(e) => mudaPag(k, { data: e.target.value || undefined })} className={`${inputCls} num w-40`} />
                    {!x.data && <span className="text-faint">(dia do serviço)</span>}
                  </label>
                )}
                {x.pendente && (
                  <label className="flex items-center gap-1.5 whitespace-nowrap text-[12px] text-soft">vence em
                    <input type="date" value={x.vencimento} aria-label="Vencimento" onChange={(e) => mudaPag(k, { vencimento: e.target.value })} className={`${inputCls} num w-40`} />
                  </label>
                )}
                <button type="button" aria-label="Remover pagamento" className="grid size-10 shrink-0 place-items-center rounded-full text-faint hover:bg-chip hover:text-negative" onClick={() => setPagamentos((l) => l.filter((_, j) => j !== k))}><X size={14} /></button>
                {x.metodo === 'link_pagamento' && (
                  <div className="flex w-full flex-wrap items-end gap-2 rounded-2xl bg-surface-2 p-2.5 shadow-[inset_0_0_0_1px_var(--border)]" data-testid="link-pagamento">
                    <p className="w-full text-[11.5px] text-faint">O valor ao lado é o do serviço (o que conta na OS). Aqui vai o que passou no cartão pelo link, até 12x.</p>
                    <div className="flex h-10 shrink-0 items-center rounded-full bg-chip p-1 text-[12.5px]" role="radiogroup" aria-label="Juros do parcelamento">
                      <button type="button" role="radio" aria-checked={!x.juros} onClick={() => mudaPag(k, { juros: false })}
                        className={`h-8 rounded-full px-3 ${!x.juros ? 'bg-surface font-semibold text-fg shadow-sm' : 'text-soft'}`}>Sem juros</button>
                      <button type="button" role="radio" aria-checked={x.juros} onClick={() => mudaPag(k, { juros: true })}
                        className={`h-8 rounded-full px-3 ${x.juros ? 'bg-surface font-semibold text-fg shadow-sm' : 'text-soft'}`}>Com juros</button>
                    </div>
                    <label className="flex flex-col gap-1 text-[11.5px] text-faint">Cobrado no cartão
                      <input value={x.cobrado} inputMode="decimal" placeholder={x.juros ? 'R$ com juros' : x.valor || 'R$'} onChange={(e) => mudaPag(k, { cobrado: e.target.value })} className={`${inputCls} num w-36 bg-surface`} />
                    </label>
                    <label className="flex flex-col gap-1 text-[11.5px] text-faint">Entrou líquido (se souber)
                      <input value={x.liquido} inputMode="decimal" placeholder="R$" onChange={(e) => mudaPag(k, { liquido: e.target.value })} className={`${inputCls} num w-36 bg-surface`} />
                    </label>
                    {(() => {
                      const cobrado = num(x.cobrado) || num(x.valor)
                      const liq = num(x.liquido)
                      return (
                        <p className="num pb-2.5 text-[12px] text-soft">
                          {x.juros && num(x.cobrado) > num(x.valor) && <>juros {formataDinheiro(num(x.cobrado) - num(x.valor))}</>}
                          {liq > 0 && cobrado > liq && <>{x.juros && num(x.cobrado) > num(x.valor) ? ' · ' : ''}taxas {formataDinheiro(cobrado - liq)}</>}
                        </p>
                      )
                    })()}
                  </div>
                )}
              </div>
            ))}
            {aReceber > 0 && (
              <p className="mb-2 text-[12px] text-soft">
                Pago agora <b className="num text-fg">{formataDinheiro(pago - aReceber)}</b> · a receber <b className="num text-warning">{formataDinheiro(aReceber)}</b>
                {' '}— a OS fica como pagamento parcial. Quando a parcela for paga, marque <b className="font-semibold text-fg">Pago</b> e confira a data: ela entra no saldo do mês em que foi paga.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {METODOS.map((m) => (
                <button key={m.v} type="button" className={`${btn.secundario} ${btn.pequeno}`} data-testid={`pagar-${m.v}`}
                  onClick={() => setPagamentos((l) => [...l, { metodo: m.v, valor: Math.max(alvo - pago, 0).toFixed(2).replace('.', ','), parcelas: 1, pendente: false, vencimento: '', ...LINHA_VAZIA }])}>
                  + {m.l}{alvo - pago > 0 ? ` ${formataDinheiro(alvo - pago)}` : ''}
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
