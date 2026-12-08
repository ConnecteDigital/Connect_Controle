'use client'

import { useId } from 'react'
import { Plus, X } from 'lucide-react'
import { Campo, inputCls, textareaCls } from '@/components/ui'
import { formataDinheiro, parseDinheiro } from '@/lib/domain/dinheiro'
import { descricaoServico } from '@/lib/domain/modelo-texto'
import type { Servico } from '@/lib/types'

/* =====================================================================
   Serviços da OS e do orçamento (o mesmo bloco nos dois): serviço do
   catálogo, valor fechado ou por metro, local/equipamento, descrição
   montada sozinha (ou editada à mão), taxa e item livre.
   ===================================================================== */

export interface ItemServico {
  servico_id: string | null
  campos: Record<string, string>
  descricao: string
  manual: boolean
  quantidade: string
  unidade: string
  valor: string
}

export const EQUIPAMENTOS = ['Roto Rooter', 'Hidrojateamento', 'Roto Rooter e Hidrojateamento', 'Hidromax', 'Caminhão de sucção']
const ROTULO_CAMPO: Record<string, string> = { local: 'Tubulação / local', equipamento: 'Equipamento' }
export const nomeServico = (nome: string) => nome.replace(/\s*\(valor fechado\)\s*/i, '')
export const virgula = (n: number | string) => String(n).replace('.', ',')
export const valorItem = (s: string) => parseDinheiro(s) ?? 0
export const qtdItem = (s: string) => Number(s.replace(',', '.')) || 0
/** Serviços que aparecem para escolher ("por metro" é a opção dentro de cada serviço). */
export const catalogoServicos = (servicos: Servico[]) => servicos.filter((s) => !/por metro/i.test(s.nome))

/** Modelo de texto quando o serviço é cobrado por metro. */
function modeloMetro(modelo: string, orcamento: boolean): string {
  if (orcamento) return modeloMetroOs(modelo).replace('foram utilizados {quantidade} metros', 'com estimativa de {quantidade} metros').replace('Foram utilizados {quantidade} metros', 'Estimativa de {quantidade} metros')
  return modeloMetroOs(modelo)
}
function modeloMetroOs(modelo: string): string {
  if (modelo.includes('{quantidade}')) return modelo
  const m = modelo.replace(/,?\s*ao custo de \{valor\}\.?/, ' ao custo de {valor_unitario} por metro linear, foram utilizados {quantidade} metros, totalizando {valor}.')
  return m !== modelo ? m : `${modelo} Foram utilizados {quantidade} metros a {valor_unitario} o metro, totalizando {valor}.`
}

/** Descrição montada pelo modelo do serviço (item do catálogo); item livre fica como está. */
export function textoDoItem(i: ItemServico, servicos: Servico[], orcamento = false): string {
  const sv = servicos.find((s) => s.id === i.servico_id)
  if (!sv) return i.descricao
  const modelo = i.unidade === 'M' && sv.modelo_texto ? modeloMetro(sv.modelo_texto, orcamento) : sv.modelo_texto
  return descricaoServico(modelo, sv.nome, i.campos, qtdItem(i.quantidade), valorItem(i.valor), i.unidade)
}

/** Item novo de um serviço do catálogo; "local" já vem com o "o que entupiu". */
export function novoItemServico(sv: Servico, servicos: Servico[], problema: string | null, orcamento = false): ItemServico {
  const campos = Object.fromEntries(sv.campos.map((c) => [c, c === 'local' ? (problema ?? '').toLowerCase() : c === 'equipamento' ? 'Roto Rooter' : '']))
  const n: ItemServico = { servico_id: sv.id, campos, descricao: '', manual: false, quantidade: '1', unidade: sv.unidade,
    valor: sv.valor_padrao ? virgula(sv.valor_padrao) : '' }
  n.descricao = textoDoItem(n, servicos, orcamento)
  return n
}

/** Item já salvo (OS/orçamento) para editar: descrição fica como foi salva. */
export const itemSalvo = (i: { servico_id: string | null; descricao: string; quantidade: number; unidade: string; valor_unitario: number }): ItemServico =>
  ({ servico_id: i.servico_id, campos: {}, descricao: i.descricao, manual: true, quantidade: virgula(i.quantidade), unidade: i.unidade, valor: virgula(i.valor_unitario) })

export const subtotalItens = (itens: ItemServico[]) => itens.reduce((s, i) => s + qtdItem(i.quantidade) * valorItem(i.valor), 0)

/** Para salvar (OS e orçamento têm o mesmo formato de item). */
export const itensParaSalvar = (itens: ItemServico[]) =>
  itens.map((i) => ({ servico_id: i.servico_id, descricao: i.descricao, quantidade: qtdItem(i.quantidade), unidade: i.unidade, valor_unitario: valorItem(i.valor) }))

export function ItensServico({ itens, setItens, servicos, problema, testidValor = 'os-valor', orcamento = false }: {
  itens: ItemServico[]
  setItens: (f: (l: ItemServico[]) => ItemServico[]) => void
  servicos: Servico[]
  problema: string | null
  testidValor?: string
  /** texto do metro como estimativa ("com estimativa de 10 metros") */
  orcamento?: boolean
}) {
  const idLista = useId()
  const catalogo = catalogoServicos(servicos)
  const num = valorItem
  const qtd = qtdItem
  const novoItem = (sv: Servico) => novoItemServico(sv, servicos, problema, orcamento)
  function atualizar(idx: number, mud: Partial<ItemServico>) {
    setItens((lista) => lista.map((i, k) => {
      if (k !== idx) return i
      const n = { ...i, ...mud }
      if (!n.manual) n.descricao = textoDoItem(n, servicos, orcamento)
      return n
    }))
  }
  function adicionar(servicoId: string) {
    const sv = servicos.find((s) => s.id === servicoId)
    if (sv) setItens((l) => [...l, novoItem(sv)])
  }
  function adicionarTaxa() {
    setItens((l) => [...l, { servico_id: null, campos: {}, descricao: 'Taxa de visita técnica / deslocamento', manual: true, quantidade: '1', unidade: 'UN', valor: '' }])
  }

  return (
    <>
      {itens.map((i, idx) => {
        const sv = servicos.find((s) => s.id === i.servico_id)
        return (
          <div key={idx} className="rounded-[20px] bg-surface-2 p-4 shadow-[inset_0_0_0_1px_var(--border)]">
            <div className="mb-3 flex items-center justify-between gap-2 text-[13.5px] font-semibold">
              <select value={i.servico_id ?? ''} aria-label="Tipo de serviço"
                onChange={(e) => {
                  const nv = servicos.find((s) => s.id === e.target.value)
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
                  <input value={i.campos[c]} list={c === 'equipamento' ? idLista : undefined}
                    onChange={(e) => atualizar(idx, { campos: { ...i.campos, [c]: e.target.value } })} className={`${inputCls} bg-surface`} />
                </Campo>
              ))}
              {i.unidade === 'M' && (
                <Campo label="Metros">
                  <input value={i.quantidade} inputMode="decimal" placeholder="ex.: 5,4" onChange={(e) => atualizar(idx, { quantidade: e.target.value })} className={`${inputCls} num bg-surface`} />
                </Campo>
              )}
              <Campo label={i.unidade === 'M' ? 'Valor do metro' : 'Valor do serviço'}>
                <input data-testid={testidValor} value={i.valor} inputMode="decimal" placeholder="R$" onChange={(e) => atualizar(idx, { valor: e.target.value })} className={`${inputCls} num bg-surface`} />
              </Campo>
            </div>
            <Campo label={i.manual ? 'Descrição (editada à mão)' : 'Descrição (montada sozinha)'} className="mt-2">
              <textarea rows={2} value={i.descricao} onChange={(e) => atualizar(idx, { descricao: e.target.value, manual: true })} className={`${textareaCls} bg-surface`} />
            </Campo>
            <p className="num mt-1.5 text-right text-[12.5px] text-soft">{i.quantidade} × {formataDinheiro(num(i.valor))} = <b className="text-fg">{formataDinheiro(qtd(i.quantidade) * num(i.valor))}</b></p>
          </div>
        )
      })}
      <datalist id={idLista}>{EQUIPAMENTOS.map((e) => <option key={e} value={e} />)}</datalist>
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
    </>
  )
}
