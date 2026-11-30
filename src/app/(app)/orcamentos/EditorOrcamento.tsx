'use client'

import { useState, useTransition } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Plus, Trash2 } from 'lucide-react'
import { Gaveta } from '@/components/Gaveta'
import { useToast } from '@/components/Toast'
import { Campo, Rotulo, btn, inputCls, textareaCls } from '@/components/ui'
import { formataDinheiro, parseDinheiro } from '@/lib/domain/dinheiro'
import { mascaraTelefone } from '@/lib/domain/telefone'
import { salvarOrcamento } from '@/app/actions/orcamentos'
import type { Orcamento, OrcamentoEntrada } from '@/lib/db/orcamentos'
import type { Servico } from '@/lib/types'
import { ddmm, numeroCurto, somaDias } from './comum'

interface ItemEdit { k: number; servico_id: string | null; descricao: string; quantidade: string; unidade: string; valor: string }

const virgula = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','))
const qtd = (s: string) => Number(s.replace(',', '.')) || 0
const din = (s: string) => parseDinheiro(s) ?? 0

export interface RascunhoOrcamento {
  chamado_id: string
  nome_contato: string | null
  telefone: string | null
  logradouro: string | null
  numero_endereco: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  problema: string | null
}

export function EditorOrcamento({ aberto, inicial, rascunho, hoje, contexto, pracaNome, uf, marcaNome, servicos, problemas, aoFechar, aoSalvar }: {
  aberto: boolean
  inicial: Orcamento | null
  /** novo orçamento a partir de um chamado: já vem com cliente e endereço */
  rascunho?: RascunhoOrcamento | null
  hoje: string
  contexto: { praca_id: string; marca_id: string }
  pracaNome: string
  uf: string | null
  marcaNome: string
  servicos: Servico[]
  problemas: string[]
  aoFechar: () => void
  aoSalvar: (o: Orcamento) => void
}) {
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const o = inicial
  const [seq, setSeq] = useState(o?.itens.length ?? 0)

  const r = o ? null : rascunho ?? null
  const [nome, setNome] = useState(o?.nome_contato ?? r?.nome_contato ?? '')
  const [telefone, setTelefone] = useState(o?.telefone ? mascaraTelefone(o.telefone) : r?.telefone ? mascaraTelefone(r.telefone) : '')
  const [logradouro, setLogradouro] = useState(o?.logradouro ?? r?.logradouro ?? '')
  const [numero, setNumero] = useState(o?.numero_endereco ?? r?.numero_endereco ?? '')
  const [complemento, setComplemento] = useState(o?.complemento ?? r?.complemento ?? '')
  const [bairro, setBairro] = useState(o?.bairro ?? r?.bairro ?? '')
  const [cidade, setCidade] = useState(o?.cidade ?? r?.cidade ?? pracaNome)
  const [problema, setProblema] = useState(o?.problema ?? r?.problema ?? '')
  const [itens, setItens] = useState<ItemEdit[]>(() => o?.itens.map((i, k) => ({
    k, servico_id: i.servico_id, descricao: i.descricao, quantidade: virgula(i.quantidade), unidade: i.unidade, valor: virgula(i.valor_unitario),
  })) ?? [])
  const [desconto, setDesconto] = useState(o?.desconto ? virgula(o.desconto) : '')
  const [validade, setValidade] = useState(o?.validade ?? somaDias(hoje, 7))
  const [condicoes, setCondicoes] = useState(o?.condicoes ?? 'Pix, dinheiro ou cartão')
  const [garantia, setGarantia] = useState(o?.garantia ?? '90 dias')
  const [observacoes, setObservacoes] = useState(o?.observacoes ?? '')

  const subtotal = itens.reduce((s, i) => s + qtd(i.quantidade) * din(i.valor), 0)
  const total = Math.max(subtotal - din(desconto), 0)

  const novoItem = (sv?: Servico) => {
    setItens((l) => [...l, { k: seq, servico_id: sv?.id ?? null, descricao: sv?.nome ?? '', quantidade: '1', unidade: sv?.unidade ?? 'UN', valor: virgula(sv?.valor_padrao) }])
    setSeq((n) => n + 1)
  }
  const mudar = (k: number, m: Partial<ItemEdit>) => setItens((l) => l.map((i) => (i.k === k ? { ...i, ...m } : i)))
  const tirar = (k: number) => setItens((l) => l.filter((i) => i.k !== k))

  const salvar = () => {
    setErro(null)
    const e: OrcamentoEntrada = {
      praca_id: o?.praca_id ?? contexto.praca_id, marca_id: o?.marca_id ?? contexto.marca_id,
      nome_contato: nome, telefone, logradouro, numero_endereco: numero, complemento, bairro, cidade, uf: o?.uf ?? uf, problema,
      itens: itens.filter((i) => i.descricao.trim() || din(i.valor)).map((i) => ({
        servico_id: i.servico_id, descricao: i.descricao, quantidade: qtd(i.quantidade), unidade: i.unidade, valor_unitario: din(i.valor),
      })),
      desconto: din(desconto), validade: validade || null, condicoes, garantia, observacoes,
      chamado_id: r?.chamado_id ?? null,
    }
    start(async () => {
      const r = await salvarOrcamento(e, o?.id)
      if (!r.ok) { setErro(r.erro); return }
      toast(o ? 'Orçamento atualizado' : `Orçamento ${numeroCurto(r.data.numero)} criado`)
      aoSalvar(r.data)
    })
  }

  const usados = new Set(itens.map((i) => i.servico_id).filter(Boolean))

  return (
    <Gaveta aberta={aberto} aoFechar={aoFechar} largura="md:max-w-[720px]"
      titulo={o ? `Editar ${numeroCurto(o.numero)}` : 'Novo orçamento'}
      sub={<>{pracaNome} · {marcaNome}</>}
      rodape={
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-soft">
              {itens.length} {itens.length === 1 ? 'item' : 'itens'}{din(desconto) > 0 && <> · desconto <span className="num">{formataDinheiro(din(desconto))}</span></>}
            </p>
            <p className="num font-display text-[22px] font-bold leading-tight tracking-[-0.03em]">{formataDinheiro(total)}</p>
          </div>
          <button type="button" className={btn.fantasma} onClick={aoFechar}>Cancelar</button>
          <button type="button" className={btn.primario} disabled={pendente} onClick={salvar}>{pendente ? 'Salvando…' : o ? 'Salvar alterações' : 'Criar orçamento'}</button>
        </div>
      }>
      <div className="flex flex-col gap-6 px-6 py-5">
        <section>
          <Rotulo className="mb-3">Cliente</Rotulo>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Campo label="Nome"><input className={inputCls} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do cliente ou condomínio" autoFocus={!o} /></Campo>
            <Campo label="Telefone (WhatsApp)"><input className={`${inputCls} num`} inputMode="tel" value={telefone} onChange={(e) => setTelefone(mascaraTelefone(e.target.value))} placeholder="(21) 90000-0000" /></Campo>
          </div>
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_96px] gap-3 sm:grid-cols-[minmax(0,1.6fr)_96px_minmax(0,1fr)]">
            <Campo label="Rua"><input className={inputCls} value={logradouro} onChange={(e) => setLogradouro(e.target.value)} placeholder="Rua, avenida…" /></Campo>
            <Campo label="Número"><input className={inputCls} value={numero} onChange={(e) => setNumero(e.target.value)} /></Campo>
            <Campo label="Complemento" className="col-span-2 sm:col-span-1"><input className={inputCls} value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="ap, bloco, loja" /></Campo>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Campo label="Bairro"><input className={inputCls} value={bairro} onChange={(e) => setBairro(e.target.value)} /></Campo>
            <Campo label="Cidade"><input className={inputCls} value={cidade} onChange={(e) => setCidade(e.target.value)} /></Campo>
            <Campo label="O que entupiu" className="col-span-2 sm:col-span-1">
              <input className={inputCls} list="orc-problemas" value={problema} onChange={(e) => setProblema(e.target.value)} placeholder="Pia, vaso, esgoto…" />
              <datalist id="orc-problemas">{problemas.map((x) => <option key={x} value={x} />)}</datalist>
            </Campo>
          </div>
        </section>

        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <Rotulo>Itens</Rotulo>
            <span className="num text-[12px] text-faint">subtotal {formataDinheiro(subtotal)}</span>
          </div>
          {servicos.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {servicos.map((s) => (
                <button key={s.id} type="button" onClick={() => novoItem(s)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] transition-colors ${usados.has(s.id) ? 'bg-primary-soft text-fg' : 'bg-chip text-soft hover:text-fg'}`}>
                  <Plus size={13} /> {s.nome}{s.valor_padrao ? <span className="num text-faint">{formataDinheiro(s.valor_padrao).replace(/,00$/, '')}</span> : null}
                </button>
              ))}
            </div>
          )}

          <div className="overflow-hidden rounded-2xl bg-surface-2 shadow-[inset_0_0_0_1px_var(--border)]">
            {itens.length > 0 && (
              <div className="hidden grid-cols-[minmax(0,1fr)_72px_116px_96px_32px] gap-2 px-3 pb-1 pt-2.5 text-[11.5px] text-faint sm:grid">
                <span>Descrição</span><span>Qtd</span><span>Valor unit.</span><span className="text-right">Total</span><span />
              </div>
            )}
            <AnimatePresence initial={false}>
              {itens.map((i) => (
                <motion.div key={i.k} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }}
                  className="overflow-hidden">
                  <div className="grid grid-cols-[72px_minmax(0,1fr)_32px] items-center gap-2 border-b border-line px-3 py-2 sm:grid-cols-[minmax(0,1fr)_72px_116px_96px_32px]">
                    <input className={`${inputCls} col-span-3 bg-surface sm:col-span-1`} value={i.descricao} onChange={(e) => mudar(i.k, { descricao: e.target.value })} placeholder="O que vai ser feito" aria-label="Descrição" />
                    <input className={`${inputCls} num bg-surface text-center`} inputMode="decimal" value={i.quantidade} onChange={(e) => mudar(i.k, { quantidade: e.target.value })} aria-label="Quantidade" />
                    <input className={`${inputCls} num bg-surface`} inputMode="decimal" value={i.valor} onChange={(e) => mudar(i.k, { valor: e.target.value })} placeholder="R$ 0,00" aria-label="Valor unitário" />
                    <span className="num hidden text-right text-[13.5px] font-medium sm:block">{formataDinheiro(qtd(i.quantidade) * din(i.valor))}</span>
                    <button type="button" onClick={() => tirar(i.k)} className="grid size-8 place-items-center rounded-full text-faint transition-colors hover:bg-chip hover:text-negative" aria-label="Tirar item"><Trash2 size={14} /></button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
            <button type="button" onClick={() => novoItem()} className="flex w-full items-center gap-1.5 px-3.5 py-3 text-[13px] text-soft transition-colors hover:text-fg">
              <Plus size={15} /> {itens.length ? 'Outro item' : 'Item livre (fora do catálogo)'}
            </button>
          </div>
        </section>

        <section>
          <Rotulo className="mb-3">Valores e condições</Rotulo>
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Desconto (R$)"><input className={`${inputCls} num`} inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} placeholder="0,00" /></Campo>
            <Campo label="Válido até" dica={
              <span className="flex gap-1">
                {[7, 15, 30].map((d) => (
                  <button key={d} type="button" onClick={() => setValidade(somaDias(hoje, d))}
                    className={`rounded-full px-2 py-0.5 transition-colors ${validade === somaDias(hoje, d) ? 'bg-ink text-on-ink' : 'bg-chip hover:text-fg'}`}>{d} dias</button>
                ))}
              </span>
            }>
              <input type="date" className={`${inputCls} num`} value={validade} min={hoje} onChange={(e) => setValidade(e.target.value)} aria-label={`Válido até ${ddmm(validade)}`} />
            </Campo>
            <Campo label="Forma de pagamento"><input className={inputCls} value={condicoes} onChange={(e) => setCondicoes(e.target.value)} /></Campo>
            <Campo label="Garantia"><input className={inputCls} value={garantia} onChange={(e) => setGarantia(e.target.value)} /></Campo>
            <Campo label="Observações (vai no texto do WhatsApp)" className="col-span-2">
              <textarea className={textareaCls} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} placeholder="Ex.: inclui caminhão de sucção; acesso pela garagem" />
            </Campo>
          </div>
        </section>

        {erro && <p role="alert" className="rounded-2xl bg-[color-mix(in_srgb,var(--negative)_9%,transparent)] px-4 py-3 text-[13px] text-negative">{erro}</p>}
      </div>
    </Gaveta>
  )
}
