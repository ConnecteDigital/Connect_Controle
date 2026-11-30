'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, X } from 'lucide-react'
import { salvarOrdemServico } from '@/app/actions/chamados'
import { editarCliente } from '@/app/actions/clientes'
import { descricaoServico } from '@/lib/domain/modelo-texto'
import { formataDinheiro, parseDinheiro } from '@/lib/domain/dinheiro'
import { formataTelefone } from '@/lib/domain/telefone'
import { Campo, btn, inputCls, textareaCls } from '@/components/ui'
import { Gaveta } from '@/components/Gaveta'
import { PeekSecao } from '@/components/peek'
import type { MetodoPagamento, OrdemServico, OsItem, Servico } from '@/lib/types'

const METODOS: { v: MetodoPagamento; l: string }[] = [
  { v: 'pix', l: 'PIX' }, { v: 'dinheiro', l: 'Dinheiro' }, { v: 'cartao_credito', l: 'Crédito' },
  { v: 'cartao_debito', l: 'Débito' }, { v: 'boleto', l: 'Boleto' },
]
const ROTULO_CAMPO: Record<string, string> = { local: 'Tubulação / local', equipamento: 'Equipamento' }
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
export function OsEditor(p: Props) {
  const router = useRouter()
  const { aberto, aoMudarAberto: setAberto } = p
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)

  const num = (s: string) => parseDinheiro(s) ?? 0
  const qtd = (s: string) => Number(s.replace(',', '.')) || 0

  function textoAuto(i: ItemEdit): string {
    const sv = p.servicos.find((s) => s.id === i.servico_id)
    return sv ? descricaoServico(sv.modelo_texto, sv.nome, i.campos, qtd(i.quantidade), num(i.valor), i.unidade) : i.descricao
  }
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
    const padrao = p.servicos.find((s) => /valor fechado/i.test(s.nome)) ?? p.servicos[0]
    return padrao ? [novoItem(padrao)] : []
  })
  const [data, setData] = useState(p.os?.data_execucao ?? p.dataPadrao)
  const [tecnicoId, setTecnicoId] = useState(p.os?.tecnico_id ?? p.tecnicoPadrao ?? '')
  const [equipe, setEquipe] = useState(p.os?.equipe ?? '')
  const [desconto, setDesconto] = useState(p.os?.desconto ? virgula(p.os.desconto) : '')
  const [pagamentos, setPagamentos] = useState<{ metodo: MetodoPagamento; valor: string }[]>(
    p.os?.pagamentos.map((x) => ({ metodo: x.metodo, valor: virgula(x.valor) })) ?? [],
  )
  const [dadosPagamento, setDadosPagamento] = useState(p.os?.dados_pagamento ?? '')
  const [garantia, setGarantia] = useState(p.os?.garantia ?? '90 dias')
  const [cpf, setCpf] = useState(p.cliente.cpf_cnpj ?? '')

  const subtotal = itens.reduce((s, i) => s + qtd(i.quantidade) * num(i.valor), 0)
  const total = Math.max(subtotal - num(desconto), 0)
  const pago = pagamentos.reduce((s, x) => s + num(x.valor), 0)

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
    const lista = equipe.split(',').map((x) => x.trim()).filter(Boolean)
    setEquipe((naEquipe(nome) ? lista.filter((x) => x !== nome) : [...lista, nome]).join(', '))
  }

  function salvar() {
    setErro(null)
    if (!itens.length) return setErro('Adicione pelo menos um serviço.')
    if (itens.some((i) => !(num(i.valor) > 0) && !/taxa/i.test(i.descricao))) return setErro('Informe o valor de cada serviço.')
    start(async () => {
      if (p.cliente.id && cpf.trim() !== (p.cliente.cpf_cnpj ?? '')) {
        const rc = await editarCliente(p.cliente.id, { cpf_cnpj: cpf.trim() || null })
        if (!rc.ok) return setErro(rc.erro)
      }
      const r = await salvarOrdemServico({
        chamado_id: p.chamadoId,
        data_execucao: data,
        tecnico_id: tecnicoId || null,
        equipe: equipe.trim() || null,
        desconto: num(desconto),
        pagamentos: pagamentos.filter((x) => num(x.valor) > 0).map((x) => ({ metodo: x.metodo, valor: num(x.valor) })),
        dados_pagamento: dadosPagamento.trim() || null,
        garantia: garantia || null,
        itens: itens.map((i) => ({ servico_id: i.servico_id, descricao: i.descricao, quantidade: qtd(i.quantidade), unidade: i.unidade, valor_unitario: num(i.valor) })),
      })
      if (!r.ok) setErro(r.erro)
      else {
        setAberto(false)
        router.refresh()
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
          {/* cliente (como no topo do documento) */}
          <section className="grid gap-3 rounded-[20px] bg-surface-2 p-4 shadow-[inset_0_0_0_1px_var(--border)] sm:grid-cols-[minmax(0,1fr)_220px]">
            <div className="min-w-0 text-[13px]">
              <p className="text-[11.5px] font-medium text-faint">Cliente</p>
              <p className="font-semibold">{p.cliente.nome || 'Sem nome'}</p>
              <p className="num text-soft">{formataTelefone(p.cliente.telefone) || 'sem telefone'}</p>
              <p className="text-soft">{p.cliente.endereco || 'sem endereço'}</p>
            </div>
            <Campo label="CPF / CNPJ do cliente" dica={p.cliente.id ? 'fica salvo na ficha do cliente' : 'cliente sem ficha: não será salvo'}>
              <input value={cpf} onChange={(e) => setCpf(e.target.value)} inputMode="numeric" placeholder="opcional" className={`${inputCls} num bg-surface`} />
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
                      {p.servicos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                      <option value="">{sv ? 'Item livre' : (i.descricao.startsWith('Taxa') ? 'Taxa' : 'Item livre')}</option>
                    </select>
                    <button type="button" aria-label="Remover serviço" className="grid size-7 place-items-center rounded-full text-faint hover:bg-chip hover:text-negative" onClick={() => setItens((l) => l.filter((_, k) => k !== idx))}><X size={14} /></button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {Object.keys(i.campos).map((c) => (
                      <Campo key={c} label={ROTULO_CAMPO[c] ?? c} className="col-span-2">
                        <input value={i.campos[c]} list={c === 'equipamento' ? 'os-equipamentos' : undefined}
                          onChange={(e) => atualizar(idx, { campos: { ...i.campos, [c]: e.target.value } })} className={`${inputCls} bg-surface`} />
                      </Campo>
                    ))}
                    <Campo label={i.unidade === 'M' ? 'Metros' : 'Quantidade'}>
                      <input value={i.quantidade} inputMode="decimal" onChange={(e) => atualizar(idx, { quantidade: e.target.value })} className={`${inputCls} num bg-surface`} />
                    </Campo>
                    <Campo label={i.unidade === 'M' ? 'Valor do metro' : 'Valor'}>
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
              {p.servicos.map((s) => (
                <button key={s.id} type="button" onClick={() => adicionar(s.id)} className="inline-flex h-8 items-center gap-1 rounded-full bg-chip px-3 text-[12.5px] text-soft hover:text-fg">
                  <Plus size={13} /> {s.nome}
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
              <p className="mb-1.5 text-[12px] font-medium text-soft">Equipe (também foram)</p>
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
              <div key={k} className="mb-2 flex gap-2">
                <select value={x.metodo} onChange={(e) => setPagamentos((l) => l.map((y, j) => j === k ? { ...y, metodo: e.target.value as MetodoPagamento } : y))} className={`${inputCls} w-36`}>
                  {METODOS.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}
                </select>
                <input value={x.valor} inputMode="decimal" placeholder="R$" onChange={(e) => setPagamentos((l) => l.map((y, j) => j === k ? { ...y, valor: e.target.value } : y))} className={`${inputCls} num w-40`} />
                <button type="button" aria-label="Remover pagamento" className="grid size-10 shrink-0 place-items-center rounded-full text-faint hover:bg-chip hover:text-negative" onClick={() => setPagamentos((l) => l.filter((_, j) => j !== k))}><X size={14} /></button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {METODOS.map((m) => (
                <button key={m.v} type="button" className={`${btn.secundario} ${btn.pequeno}`} data-testid={`pagar-${m.v}`}
                  onClick={() => setPagamentos((l) => [...l, { metodo: m.v, valor: Math.max(total - pago, 0).toFixed(2).replace('.', ',') }])}>
                  + {m.l}{total - pago > 0 ? ` ${formataDinheiro(total - pago)}` : ''}
                </button>
              ))}
            </div>
            <Campo label="Dados de pagamento (sai no documento)" className="mt-3">
              <input value={dadosPagamento} onChange={(e) => setDadosPagamento(e.target.value)} placeholder="ex.: PAGAMENTO EFETUADO VIA PIX 30/11/2026" className={inputCls} />
            </Campo>
          </section>

          {erro && <p className="rounded-2xl bg-[color-mix(in_srgb,var(--negative)_10%,transparent)] px-3.5 py-2.5 text-[13px] text-negative" role="alert">{erro}</p>}
        </div>
      </Gaveta>
    </>
  )
}
