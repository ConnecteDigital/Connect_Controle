'use client'

import { useState, useTransition } from 'react'
import { Gaveta } from '@/components/Gaveta'
import { useToast } from '@/components/Toast'
import { Campo, Rotulo, btn, inputCls, textareaCls } from '@/components/ui'
import { formataDinheiro, parseDinheiro } from '@/lib/domain/dinheiro'
import { mascaraTelefone } from '@/lib/domain/telefone'
import { salvarOrcamento } from '@/app/actions/orcamentos'
import type { Orcamento, OrcamentoEntrada } from '@/lib/db/orcamentos'
import type { Servico } from '@/lib/types'
import { ddmm, numeroCurto, somaDias } from './comum'
import { EscolhaTecnicos } from '@/components/chamado/EscolhaTecnicos'
import { listaTecnicos } from '@/lib/domain/tecnicos'
import { ItensServico, catalogoServicos, textoDoItem, itemSalvo, itensParaSalvar, novoItemServico, subtotalItens, valorItem, type ItemServico } from '@/components/os/ItensServico'

const virgula = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','))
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
  tecnico_id?: string | null
  tecnico2_id?: string | null
}

export function EditorOrcamento({ aberto, inicial, rascunho, hoje, contexto, pracaNome, uf, marcaNome, servicos, problemas, tecnicos = [], aoFechar, aoSalvar }: {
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
  /** técnicos ativos da praça */
  tecnicos?: { id: string; nome: string }[]
  aoFechar: () => void
  aoSalvar: (o: Orcamento) => void
}) {
  const toast = useToast()
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const o = inicial

  const r = o ? null : rascunho ?? null
  const [nome, setNome] = useState(o?.nome_contato ?? r?.nome_contato ?? '')
  const [telefone, setTelefone] = useState(o?.telefone ? mascaraTelefone(o.telefone) : r?.telefone ? mascaraTelefone(r.telefone) : '')
  const [logradouro, setLogradouro] = useState(o?.logradouro ?? r?.logradouro ?? '')
  const [numero, setNumero] = useState(o?.numero_endereco ?? r?.numero_endereco ?? '')
  const [complemento, setComplemento] = useState(o?.complemento ?? r?.complemento ?? '')
  const [bairro, setBairro] = useState(o?.bairro ?? r?.bairro ?? '')
  const [cidade, setCidade] = useState(o?.cidade ?? r?.cidade ?? pracaNome)
  const [problema, setProblema] = useState(o?.problema ?? r?.problema ?? '')
  // novo: já começa com a desobstrução (como a OS); editando: os itens como foram salvos
  const [itens, setItens] = useState<ItemServico[]>(() => {
    if (o) return o.itens.map(itemSalvo)
    const cat = catalogoServicos(servicos)
    const padrao = cat.find((x) => /^desobstru/i.test(x.nome)) ?? cat[0]
    return padrao ? [novoItemServico(padrao, servicos, r?.problema ?? null, true)] : []
  })
  const [desconto, setDesconto] = useState(o?.desconto ? virgula(o.desconto) : '')
  const [validade, setValidade] = useState(o?.validade ?? somaDias(hoje, 7))
  const [condicoes, setCondicoes] = useState(o?.condicoes ?? 'Pix, dinheiro ou cartão')
  const [garantia, setGarantia] = useState(o?.garantia ?? '90 dias')
  const [observacoes, setObservacoes] = useState(o?.observacoes ?? '')
  // técnico que foi ao cliente (sai no PDF); do chamado, quando vem de um
  const [tecs, setTecs] = useState<string[]>(() => o ? listaTecnicos(o.tecnico_id, o.tecnico2_id) : listaTecnicos(r?.tecnico_id, r?.tecnico2_id))
  // técnico salvo que saiu da lista (inativo/outra praça) continua aparecendo
  const opcoesTec = [...tecnicos, ...(o ? listaTecnicos(o.tecnico_id, o.tecnico2_id)
    .filter((id) => !tecnicos.some((t) => t.id === id))
    .map((id, k) => ({ id, nome: (o.tecnico_nome?.split(' e ')[[o.tecnico_id, o.tecnico2_id].indexOf(id)] ?? `Técnico ${k + 1}`) })) : [])]

  const subtotal = subtotalItens(itens)

  /** "O que entupiu" mudou: o local dos serviços que ainda acompanham o problema muda junto. */
  function mudarProblema(v: string) {
    const antes = problema.toLowerCase()
    setProblema(v)
    setItens((l) => l.map((i) => {
      if (i.manual || !('local' in i.campos) || (i.campos.local && i.campos.local !== antes)) return i
      const n = { ...i, campos: { ...i.campos, local: v.toLowerCase() } }
      return { ...n, descricao: textoDoItem(n, servicos, true) }
    }))
  }
  const total = Math.max(subtotal - din(desconto), 0)

  const salvar = () => {
    setErro(null)
    const e: OrcamentoEntrada = {
      praca_id: o?.praca_id ?? contexto.praca_id, marca_id: o?.marca_id ?? contexto.marca_id,
      nome_contato: nome, telefone, logradouro, numero_endereco: numero, complemento, bairro, cidade, uf: o?.uf ?? uf, problema,
      itens: itensParaSalvar(itens.filter((i) => i.descricao.trim() || valorItem(i.valor))),
      desconto: din(desconto), validade: validade || null, condicoes, garantia, observacoes,
      chamado_id: r?.chamado_id ?? null,
      tecnico_id: tecs[0] ?? null,
      tecnico2_id: tecs[1] ?? null,
    }
    start(async () => {
      const r = await salvarOrcamento(e, o?.id)
      if (!r.ok) { setErro(r.erro); return }
      toast(o ? 'Orçamento atualizado' : `Orçamento ${numeroCurto(r.data.numero)} criado`)
      aoSalvar(r.data)
    })
  }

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
              <input className={inputCls} list="orc-problemas" value={problema} onChange={(e) => mudarProblema(e.target.value)} placeholder="Pia, vaso, esgoto…" />
              <datalist id="orc-problemas">{problemas.map((x) => <option key={x} value={x} />)}</datalist>
            </Campo>
          </div>
        </section>

        <section>
          <Rotulo className="mb-1">Técnico</Rotulo>
          <p className="mb-2.5 text-[12.5px] text-soft">Quem foi ao cliente e fez o orçamento. Sai no PDF, pro cliente reconhecer quem esteve lá.</p>
          <EscolhaTecnicos tecnicos={opcoesTec} valor={tecs} aoMudar={setTecs} testid="orc-tecnicos" />
        </section>

        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <Rotulo>Itens</Rotulo>
            <span className="num text-[12px] text-faint">subtotal {formataDinheiro(subtotal)}</span>
          </div>
          <div className="flex flex-col gap-3">
            <ItensServico itens={itens} setItens={setItens} servicos={servicos} problema={problema || null} testidValor="orc-valor" orcamento />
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
            <Campo label="Observações (vai no PDF)" className="col-span-2">
              <textarea className={textareaCls} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} placeholder="Ex.: inclui caminhão de sucção; acesso pela garagem" />
            </Campo>
          </div>
        </section>

        {erro && <p role="alert" className="rounded-2xl bg-[color-mix(in_srgb,var(--negative)_9%,transparent)] px-4 py-3 text-[13px] text-negative">{erro}</p>}
      </div>
    </Gaveta>
  )
}
