'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { salvarOrdemServico } from '@/app/actions/chamados'
import { descricaoServico } from '@/lib/domain/modelo-texto'
import { formataDinheiro, parseDinheiro } from '@/lib/domain/dinheiro'
import { Campo, btn, inputCls } from '@/components/ui'
import { Gaveta } from '@/components/Gaveta'
import { PeekSecao } from '@/components/peek'
import { X } from 'lucide-react'
import type { MetodoPagamento, OrdemServico, OsItem, Servico } from '@/lib/types'

const METODOS: { v: MetodoPagamento; l: string }[] = [
  { v: 'pix', l: 'PIX' }, { v: 'dinheiro', l: 'Dinheiro' }, { v: 'cartao_credito', l: 'Crédito' },
  { v: 'cartao_debito', l: 'Débito' }, { v: 'boleto', l: 'Boleto' },
]
const ROTULO_CAMPO: Record<string, string> = { local: 'Tubulação / local', equipamento: 'Equipamento' }

interface ItemEdit {
  servico_id: string | null
  campos: Record<string, string>
  descricao: string
  manual: boolean
  quantidade: string
  unidade: string
  valor: string
}

interface Props {
  chamadoId: string
  os: (OrdemServico & { itens: OsItem[] }) | null
  servicos: Servico[]
  tecnicos: { id: string; nome: string }[]
  tecnicoPadrao: string | null
  problema: string | null
  dataPadrao: string
  abrir: boolean
}

export function OsEditor(p: Props) {
  const router = useRouter()
  const [aberto, setAberto] = useState(p.abrir)
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)

  const [itens, setItens] = useState<ItemEdit[]>(
    p.os?.itens.map((i) => ({ servico_id: i.servico_id, campos: {}, descricao: i.descricao, manual: true,
      quantidade: String(i.quantidade).replace('.', ','), unidade: i.unidade, valor: String(i.valor_unitario).replace('.', ',') })) ?? [],
  )
  const [data, setData] = useState(p.os?.data_execucao ?? p.dataPadrao)
  const [tecnicoId, setTecnicoId] = useState(p.os?.tecnico_id ?? p.tecnicoPadrao ?? '')
  const [desconto, setDesconto] = useState(p.os?.desconto ? String(p.os.desconto).replace('.', ',') : '')
  const [pagamentos, setPagamentos] = useState<{ metodo: MetodoPagamento; valor: string }[]>(
    p.os?.pagamentos.map((x) => ({ metodo: x.metodo, valor: String(x.valor).replace('.', ',') })) ?? [],
  )
  const [garantia, setGarantia] = useState(p.os?.garantia ?? '')

  const num = (s: string) => parseDinheiro(s) ?? 0
  const qtd = (s: string) => Number(s.replace(',', '.')) || 0
  const subtotal = itens.reduce((s, i) => s + qtd(i.quantidade) * num(i.valor), 0)
  const total = Math.max(subtotal - num(desconto), 0)
  const pago = pagamentos.reduce((s, x) => s + num(x.valor), 0)

  function textoAuto(i: ItemEdit): string {
    const sv = p.servicos.find((s) => s.id === i.servico_id)
    return sv ? descricaoServico(sv.modelo_texto, sv.nome, i.campos, qtd(i.quantidade), num(i.valor), i.unidade) : i.descricao
  }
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
    if (!sv) return
    const campos = Object.fromEntries(sv.campos.map((c) => [c, c === 'local' ? (p.problema ?? '').toLowerCase() : '']))
    const novo: ItemEdit = { servico_id: sv.id, campos, descricao: '', manual: false, quantidade: '1', unidade: sv.unidade,
      valor: sv.valor_padrao ? String(sv.valor_padrao).replace('.', ',') : '' }
    novo.descricao = textoAuto(novo)
    setItens((l) => [...l, novo])
  }

  function salvar() {
    setErro(null)
    start(async () => {
      const r = await salvarOrdemServico({
        chamado_id: p.chamadoId,
        data_execucao: data,
        tecnico_id: tecnicoId || null,
        desconto: num(desconto),
        pagamentos: pagamentos.filter((x) => num(x.valor) > 0).map((x) => ({ metodo: x.metodo, valor: num(x.valor) })),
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

  const resumo = (
    <PeekSecao titulo={p.os ? `Ordem de serviço · ${p.os.numero}` : 'Ordem de serviço'}
      acao={<button type="button" className={`${btn.secundario} ${btn.pequeno}`} onClick={() => setAberto(true)} data-testid="abrir-os">{p.os ? 'Editar' : 'Preencher OS'}</button>}>
      <div className="px-[22px] pb-4 text-[13px]" id="os">
        {p.os ? (
          <>
            {p.os.itens.map((i) => (
              <div key={i.id} className="flex justify-between gap-3 py-1"><span className="min-w-0 text-soft">{i.descricao}</span><b className="num shrink-0 font-semibold">{formataDinheiro(i.total)}</b></div>
            ))}
            <div className="mt-2 flex items-center justify-between rounded-2xl bg-surface-2 px-3.5 py-2.5">
              <span className={`text-[12.5px] ${p.os.status_pagamento === 'pago' ? 'text-positive' : 'text-warning'}`}>
                {p.os.status_pagamento === 'pago' ? 'Pago' : p.os.status_pagamento === 'parcial' ? `Parcial · ${formataDinheiro(p.os.valor_pago)}` : 'Pagamento pendente'}
              </span>
              <b className="num font-display text-[18px] font-bold tracking-[-0.02em]" data-testid="os-total">{formataDinheiro(p.os.total)}</b>
            </div>
          </>
        ) : <p className="text-soft">Quando o serviço for feito, preencha a OS — o chamado vira <b className="text-fg">Executado</b>.</p>}
      </div>
    </PeekSecao>
  )

  return (
    <>
      {resumo}
      <Gaveta aberta={aberto} aoFechar={() => setAberto(false)} titulo={p.os ? `Editar OS ${p.os.numero}` : 'Nova ordem de serviço'}
        sub="Os serviços viram o texto da OS sozinhos — dá para ajustar à mão."
        rodape={
          <div className="flex flex-wrap items-center gap-3">
            <div className="mr-auto flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[12.5px] text-soft">
              <span>Total <b className="num font-display text-[20px] font-bold tracking-[-0.02em] text-fg">{formataDinheiro(total)}</b></span>
              <span>Pago <b className="num text-fg">{formataDinheiro(pago)}</b></span>
              {pago < total && <span className="text-warning">falta {formataDinheiro(total - pago)}</span>}
            </div>
            <button type="button" onClick={() => setAberto(false)} className={btn.fantasma}>Fechar</button>
            <button type="button" disabled={pendente} onClick={salvar} className={btn.primario} data-testid="salvar-os">
              {pendente ? 'Salvando…' : 'Salvar OS'}
            </button>
          </div>
        }>
        <div className="flex flex-col gap-4 p-6">
          {itens.map((i, idx) => {
            const sv = p.servicos.find((s) => s.id === i.servico_id)
            return (
              <div key={idx} className="rounded-[20px] bg-surface-2 p-4 shadow-[inset_0_0_0_1px_var(--border)]">
                <div className="mb-3 flex items-center justify-between text-[13.5px] font-semibold">
                  {sv?.nome ?? 'Item livre'}
                  <button type="button" aria-label="Remover serviço" className="grid size-7 place-items-center rounded-full text-faint hover:bg-chip hover:text-negative" onClick={() => setItens((l) => l.filter((_, k) => k !== idx))}><X size={14} /></button>
                </div>
                <div className="grid gap-2 sm:grid-cols-4">
                  {Object.keys(i.campos).map((c) => (
                    <Campo key={c} label={ROTULO_CAMPO[c] ?? c} className="sm:col-span-2">
                      <input value={i.campos[c]} onChange={(e) => atualizar(idx, { campos: { ...i.campos, [c]: e.target.value } })} className={inputCls} />
                    </Campo>
                  ))}
                  <Campo label={i.unidade === 'M' ? 'Metros' : 'Quantidade'}>
                    <input value={i.quantidade} inputMode="decimal" onChange={(e) => atualizar(idx, { quantidade: e.target.value })} className={inputCls} />
                  </Campo>
                  <Campo label={i.unidade === 'M' ? 'Valor do metro' : 'Valor'}>
                    <input data-testid="os-valor" value={i.valor} inputMode="decimal" placeholder="R$" onChange={(e) => atualizar(idx, { valor: e.target.value })} className={inputCls} />
                  </Campo>
                </div>
                <Campo label={i.manual ? 'Descrição (editada à mão)' : 'Descrição (montada sozinha)'} className="mt-2">
                  <textarea rows={2} value={i.descricao} onChange={(e) => atualizar(idx, { descricao: e.target.value, manual: true })} className={inputCls} />
                </Campo>
              </div>
            )
          })}

          <div className="flex flex-wrap items-center gap-2">
            <select data-testid="os-servico" value="" onChange={(e) => adicionar(e.target.value)} className={`${inputCls} sm:w-72`}>
              <option value="">+ Adicionar serviço do catálogo…</option>
              {p.servicos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
            <button type="button" className={btn.secundario}
              onClick={() => setItens((l) => [...l, { servico_id: null, campos: {}, descricao: '', manual: true, quantidade: '1', unidade: 'UN', valor: '' }])}>
              + Item livre
            </button>
          </div>

          <div className="grid gap-2 sm:grid-cols-4">
            <Campo label="Data da execução"><input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputCls} /></Campo>
            <Campo label="Técnico">
              <select value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)} className={inputCls}>
                <option value="">—</option>
                {p.tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Desconto"><input value={desconto} inputMode="decimal" placeholder="R$" onChange={(e) => setDesconto(e.target.value)} className={inputCls} /></Campo>
            <Campo label="Garantia"><input value={garantia} onChange={(e) => setGarantia(e.target.value)} placeholder="ex.: 90 dias" className={inputCls} /></Campo>
          </div>

          <div>
            <div className="mb-2 text-[12px] font-medium text-soft">Pagamento</div>
            {pagamentos.map((x, k) => (
              <div key={k} className="mb-2 flex gap-2">
                <select value={x.metodo} onChange={(e) => setPagamentos((l) => l.map((y, j) => j === k ? { ...y, metodo: e.target.value as MetodoPagamento } : y))} className={`${inputCls} w-36`}>
                  {METODOS.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}
                </select>
                <input value={x.valor} inputMode="decimal" placeholder="R$" onChange={(e) => setPagamentos((l) => l.map((y, j) => j === k ? { ...y, valor: e.target.value } : y))} className={`${inputCls} w-40`} />
                <button type="button" aria-label="Remover pagamento" className="grid size-10 shrink-0 place-items-center rounded-full text-faint hover:bg-chip hover:text-negative" onClick={() => setPagamentos((l) => l.filter((_, j) => j !== k))}><X size={14} /></button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {METODOS.slice(0, 4).map((m) => (
                <button key={m.v} type="button" className={`${btn.secundario} ${btn.pequeno}`} data-testid={`pagar-${m.v}`}
                  onClick={() => setPagamentos((l) => [...l, { metodo: m.v, valor: String(Math.max(total - pago, 0).toFixed(2)).replace('.', ',') }])}>
                  + {m.l}{l(total - pago)}
                </button>
              ))}
            </div>
          </div>

          {erro && <p className="rounded-2xl bg-[color-mix(in_srgb,var(--negative)_10%,transparent)] px-3.5 py-2.5 text-[13px] text-negative" role="alert">{erro}</p>}
        </div>
      </Gaveta>
    </>
  )
}

function l(resto: number) {
  return resto > 0 ? ` ${formataDinheiro(resto)}` : ''
}
