'use client'

import { useState } from 'react'
import { motion } from 'motion/react'
import { ArrowDownLeft, ArrowUpRight, Check, ChevronDown } from 'lucide-react'
import { formataDinheiro, parseDinheiro } from '@/lib/domain/dinheiro'
import { Campo, inputCls, textareaCls } from '@/components/ui'
import type { CategoriaFinanceira, EntradaLancamento, Lancamento, TipoLancamento } from '@/lib/db/financeiro'
import { corCategoria } from '@/lib/db/financeiro'
import { Chave, type PracaOpcao } from './comum'

export interface MarcaOpcao { id: string; nome_curto: string; cor: string | null }

/** Estado do formulário (texto do jeito que foi digitado). */
export interface RascunhoLancamento {
  tipo: TipoLancamento
  valor: string
  descricao: string
  categoria_id: string | null
  praca_id: string
  marca_id: string
  fornecedor: string
  vencimento: string
  pago: boolean
  pago_em: string
  recorrente: boolean
  observacoes: string
}

export function rascunhoInicial(hoje: string, praca_id: string | null, base?: Lancamento | null): RascunhoLancamento {
  if (base) {
    return {
      tipo: base.tipo,
      valor: base.valor.toFixed(2).replace('.', ','),
      descricao: base.descricao,
      categoria_id: base.categoria_id,
      praca_id: base.praca_id ?? '',
      marca_id: base.marca_id ?? '',
      fornecedor: base.fornecedor ?? '',
      vencimento: base.vencimento,
      pago: base.status === 'pago',
      pago_em: base.pago_em ?? hoje,
      recorrente: base.recorrente,
      observacoes: base.observacoes ?? '',
    }
  }
  return {
    tipo: 'saida', valor: '', descricao: '', categoria_id: null, praca_id: praca_id ?? '', marca_id: '', fornecedor: '',
    vencimento: hoje, pago: false, pago_em: hoje, recorrente: false, observacoes: '',
  }
}

/** Converte o rascunho no que a action espera (ou devolve o erro para mostrar). */
export function paraEntrada(r: RascunhoLancamento): { ok: true; e: EntradaLancamento } | { ok: false; erro: string } {
  const valor = parseDinheiro(r.valor)
  if (!valor || valor <= 0) return { ok: false, erro: 'Informe o valor.' }
  if (!r.descricao.trim()) return { ok: false, erro: 'Descreva o lançamento.' }
  if (!r.vencimento) return { ok: false, erro: 'Informe o vencimento.' }
  return {
    ok: true,
    e: {
      tipo: r.tipo, valor, descricao: r.descricao, categoria_id: r.categoria_id, praca_id: r.praca_id || null, marca_id: r.marca_id || null,
      fornecedor: r.fornecedor || null, vencimento: r.vencimento, pago_em: r.pago ? r.pago_em || r.vencimento : null,
      recorrente: r.recorrente, observacoes: r.observacoes || null,
    },
  }
}

const selectCls = `${inputCls} appearance-none pr-9`

/** Formulário da gaveta "Novo lançamento" / "Editar lançamento". */
export function FormLancamento({ r, mudar, categorias, pracas, marcas, idForm, aoEnviar }: {
  r: RascunhoLancamento
  mudar: (m: Partial<RascunhoLancamento>) => void
  categorias: CategoriaFinanceira[]
  pracas: PracaOpcao[]
  marcas: MarcaOpcao[]
  idForm: string
  aoEnviar: () => void
}) {
  const cats = categorias.filter((c) => c.tipo === r.tipo)
  const [tocouValor, setTocouValor] = useState(false)
  const valor = parseDinheiro(r.valor)
  const entrada = r.tipo === 'entrada'

  return (
    <form id={idForm} onSubmit={(ev) => { ev.preventDefault(); aoEnviar() }} className="flex flex-col gap-5 px-6 py-5">
      {/* tipo: segmentado grande */}
      <div className="grid grid-cols-2 rounded-full bg-chip p-1" role="radiogroup" aria-label="Tipo">
        {(['entrada', 'saida'] as const).map((t) => {
          const on = r.tipo === t
          const Icone = t === 'entrada' ? ArrowDownLeft : ArrowUpRight
          return (
            <button key={t} type="button" role="radio" aria-checked={on}
              onClick={() => mudar({ tipo: t, categoria_id: r.tipo === t ? r.categoria_id : null })}
              className={`relative flex h-11 items-center justify-center gap-2 rounded-full text-[14px] transition-colors ${on ? 'font-semibold' : 'text-soft hover:text-fg'} ${on && t === 'saida' ? 'text-on-ink' : ''}`}>
              {on && (
                <motion.span layoutId="tipo-lanc" transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                  className={`absolute inset-0 rounded-full ${t === 'saida' ? 'bg-ink' : 'bg-surface shadow-[0_1px_3px_rgba(0,0,0,.1)]'}`} />
              )}
              <Icone size={17} strokeWidth={2.2} className={`relative ${on && t === 'entrada' ? 'text-positive' : ''}`} />
              <span className="relative">{t === 'entrada' ? 'Entrada' : 'Saída'}</span>
            </button>
          )
        })}
      </div>

      {/* valor grande */}
      <div>
        <label htmlFor={`${idForm}-valor`} className="text-[12px] font-medium text-soft">Valor</label>
        <div className={`mt-1.5 flex items-baseline gap-2 rounded-[20px] bg-chip px-4 py-3 transition-shadow focus-within:bg-surface focus-within:shadow-[0_0_0_1.5px_var(--primary),0_0_0_5px_var(--primary-soft)] ${tocouValor && !valor ? 'shadow-[0_0_0_1.5px_var(--negative)]' : ''}`}>
          <span className="font-display text-[20px] font-semibold text-faint">R$</span>
          <input id={`${idForm}-valor`} inputMode="decimal" autoComplete="off" placeholder="0,00" value={r.valor} autoFocus
            onChange={(e) => mudar({ valor: e.target.value.replace(/[^\d.,]/g, '') })} onBlur={() => setTocouValor(true)}
            className={`num w-full min-w-0 bg-transparent focus-visible:outline-none font-display text-[34px] font-bold leading-none tracking-[-0.03em] outline-none placeholder:text-faint/60 ${entrada ? 'text-positive' : 'text-fg'}`} />
        </div>
      </div>

      <Campo label="Descrição">
        <input value={r.descricao} onChange={(e) => mudar({ descricao: e.target.value })} className={inputCls}
          placeholder={entrada ? 'Ex.: repasse Hidrovac — serviço em Niterói' : 'Ex.: Google Ads — campanha Rio'} maxLength={140} />
      </Campo>

      <div>
        <p className="mb-2 text-[12px] font-medium text-soft">Categoria</p>
        <div className="flex flex-wrap gap-1.5">
          {cats.map((c) => {
            const on = r.categoria_id === c.id
            return (
              <button key={c.id} type="button" onClick={() => mudar({ categoria_id: on ? null : c.id })} aria-pressed={on}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] transition-colors ${on ? 'bg-ink font-semibold text-on-ink' : 'bg-chip text-soft hover:text-fg'}`}>
                {on ? <Check size={13} strokeWidth={2.6} /> : <span className="size-2 rounded-full" style={{ background: corCategoria(c) }} />}
                {c.nome}
              </button>
            )
          })}
          {!cats.length && <p className="text-[12.5px] text-faint">Nenhuma categoria de {entrada ? 'entrada' : 'saída'} cadastrada.</p>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Campo label="Praça">
          <Seletor value={r.praca_id} onChange={(v) => mudar({ praca_id: v })}>
            <option value="">Geral da rede</option>
            {pracas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </Seletor>
        </Campo>
        <Campo label="Marca (opcional)">
          <Seletor value={r.marca_id} onChange={(v) => mudar({ marca_id: v })}>
            <option value="">Todas / nenhuma</option>
            {marcas.map((m) => <option key={m.id} value={m.id}>{m.nome_curto}</option>)}
          </Seletor>
        </Campo>
        <Campo label={entrada ? 'Quem pagou' : 'Fornecedor'} className="sm:col-span-2">
          <input value={r.fornecedor} onChange={(e) => mudar({ fornecedor: e.target.value })} className={inputCls}
            placeholder={entrada ? 'Ex.: Hidrovac Sucção' : 'Ex.: Posto Shell Av. Brasil'} maxLength={120} />
        </Campo>
        <Campo label="Vencimento">
          <input type="date" value={r.vencimento} onChange={(e) => mudar({ vencimento: e.target.value })} className={inputCls} required />
        </Campo>
        <Campo label="Pago em" dica={r.pago ? undefined : 'em aberto'}>
          <input type="date" value={r.pago ? r.pago_em : ''} disabled={!r.pago} onChange={(e) => mudar({ pago_em: e.target.value })}
            className={`${inputCls} disabled:opacity-50`} />
        </Campo>
      </div>

      <div className="flex flex-col gap-2">
        <Chave ligado={r.pago} aoMudar={(v) => mudar({ pago: v })} dica={r.pago ? `Entra no saldo em ${r.pago_em.split('-').reverse().slice(0, 2).join('/')}` : 'Fica em "a pagar" até marcar como pago'}>
          {entrada ? 'Já recebido' : 'Já está pago'}
        </Chave>
        <Chave ligado={r.recorrente} aoMudar={(v) => mudar({ recorrente: v })} dica="Aluguel, internet, salários: conta que repete todo mês">
          Conta fixa
        </Chave>
      </div>

      <Campo label="Observações">
        <textarea value={r.observacoes} onChange={(e) => mudar({ observacoes: e.target.value })} className={textareaCls} rows={2}
          placeholder="Nº do boleto, forma de pagamento, combinado…" />
      </Campo>

      {valor ? <p className="sr-only" aria-live="polite">{formataDinheiro(valor)}</p> : null}
    </form>
  )
}

function Seletor({ value, onChange, children }: { value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <span className="relative block">
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>{children}</select>
      <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-faint" />
    </span>
  )
}
