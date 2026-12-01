'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, RotateCcw, Search, UserPlus } from 'lucide-react'
import { Gaveta } from '@/components/Gaveta'
import { Campo, btn, inputCls, textareaCls } from '@/components/ui'
import { useToast } from '@/components/Toast'
import { buscarParaRetorno, lancarRetorno, servicoParaRetorno, type ServicoParaRetorno } from '@/app/actions/retorno'
import { hojeSP } from '@/lib/domain/periodo'
import { formataTelefone, mascaraTelefone } from '@/lib/domain/telefone'
import { dataBR } from '@/lib/domain/romaneio'
import type { Contexto } from '@/lib/types'

interface Cad {
  pracas: { id: string; nome: string; uf: string | null }[]
  marcas: { id: string; nome_curto: string; cor: string | null }[]
  tecnicos: { id: string; nome: string; praca_id: string | null; pracas_extra?: string[] | null }[]
}

const atende = (t: Cad['tecnicos'][number], praca: string) => !t.praca_id || t.praca_id === praca || !!t.pracas_extra?.includes(praca)

/**
 * "Lançar retorno": escolhe o serviço original (nome, telefone, nº do chamado
 * ou da OS) — ou cadastra o cliente na hora se o serviço não está no
 * sistema — e agenda o técnico. O retorno vira um chamado agendado.
 */
export function LancarRetorno({ aberto, aoFechar, cad, contexto, origemId }: {
  aberto: boolean
  aoFechar: () => void
  cad: Cad
  contexto: Contexto
  /** já abre com esse serviço escolhido */
  origemId?: string | null
}) {
  const router = useRouter()
  const toast = useToast()
  const [salvando, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [modo, setModo] = useState<'buscar' | 'manual'>('buscar')
  const [q, setQ] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [resultados, setResultados] = useState<ServicoParaRetorno[] | null>(null)
  const [origem, setOrigem] = useState<ServicoParaRetorno | null>(null)
  const [m, setM] = useState({ nome: '', telefone: '', rua: '', numero: '', bairro: '', cidade: '', problema: '' })
  const [data, setData] = useState(() => hojeSP())
  const [hora, setHora] = useState('')
  const [tecnicoId, setTecnicoId] = useState('')
  const [obs, setObs] = useState('')

  // abre já com o serviço pedido (botão "Lançar retorno" dentro do chamado)
  useEffect(() => {
    if (!aberto || !origemId) return
    let vivo = true
    servicoParaRetorno(origemId).then((r) => { if (vivo && r.ok && r.data) setOrigem(r.data) })
    return () => { vivo = false }
  }, [aberto, origemId])

  // busca com pausa curta enquanto digita
  useEffect(() => {
    if (modo !== 'buscar' || origem) return
    const t = setTimeout(async () => {
      if (q.trim().length < 2) { setResultados(null); return }
      setBuscando(true)
      const r = await buscarParaRetorno(q)
      setBuscando(false)
      setResultados(r.ok ? r.data : [])
    }, 300)
    return () => clearTimeout(t)
  }, [q, modo, origem])

  const praca = origem?.praca_id ?? contexto.praca_id
  const tecnicos = cad.tecnicos.filter((t) => atende(t, praca))
  const nomePraca = (id: string) => cad.pracas.find((p) => p.id === id)?.nome ?? ''
  const marca = (id: string) => cad.marcas.find((x) => x.id === id)

  function salvar() {
    setErro(null)
    if (modo === 'buscar' && !origem) return setErro('Escolha o serviço do retorno (ou cadastre o cliente).')
    if (modo === 'manual' && !m.nome.trim() && !m.telefone.trim()) return setErro('Informe o nome ou o telefone do cliente.')
    if (!data) return setErro('Informe a data do retorno.')
    const pracaUf = cad.pracas.find((p) => p.id === contexto.praca_id)?.uf ?? null
    start(async () => {
      const r = await lancarRetorno({
        origem_id: modo === 'buscar' ? origem!.id : null,
        manual: modo === 'manual' ? {
          contexto, nome_contato: m.nome, telefone: m.telefone || null, logradouro: m.rua || null, numero_endereco: m.numero || null,
          bairro: m.bairro || null, cidade: m.cidade || null, uf: pracaUf, problema: m.problema || null,
        } : null,
        agendado_data: data, agendado_hora: hora || null, tecnico_id: tecnicoId || null, observacoes: obs.trim() || null,
      })
      if (!r.ok) return setErro(r.erro)
      toast(`Retorno ${r.data.numero} agendado`)
      aoFechar()
      router.push(`/chamados?id=${r.data.id}&romaneio=1&praca=${r.data.praca_id}`)
    })
  }

  const chip = (on: boolean) => `h-8 rounded-full px-3 text-[12.5px] transition-colors ${on ? 'bg-ink font-semibold text-on-ink' : 'bg-surface text-soft shadow-[0_0_0_1px_var(--border)] hover:text-fg'}`

  return (
    <Gaveta aberta={aberto} aoFechar={aoFechar} titulo="Lançar retorno" fecharFora={false} largura="max-w-[620px]"
      sub="O técnico volta no cliente. Só o retorno não tem cobrança; se tiver serviço a mais, vira OS nova."
      rodape={
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={aoFechar} className={btn.fantasma}>Cancelar</button>
          <button type="button" onClick={salvar} disabled={salvando} className={btn.primario} data-testid="salvar-retorno">
            {salvando ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />} Agendar retorno
          </button>
        </div>
      }>
      <div className="flex flex-col gap-5 px-6 py-5">
        {/* serviço original */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <p className="font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">Serviço</p>
            <div className="flex gap-1 rounded-full bg-chip p-1 text-[12px]">
              <button type="button" onClick={() => setModo('buscar')} className={`rounded-full px-3 py-1 ${modo === 'buscar' ? 'bg-surface font-semibold shadow-sombra' : 'text-soft'}`}>Já está no sistema</button>
              <button type="button" onClick={() => { setModo('manual'); setOrigem(null) }} className={`rounded-full px-3 py-1 ${modo === 'manual' ? 'bg-surface font-semibold shadow-sombra' : 'text-soft'}`}>Não está</button>
            </div>
          </div>

          {modo === 'buscar' && (origem ? (
            <div className="rounded-2xl bg-surface-2 p-3.5 shadow-[inset_0_0_0_1.5px_var(--primary)]" data-testid="origem-retorno">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold">{origem.nome_contato || 'Sem nome'}</p>
                  <p className="text-[12.5px] text-soft">
                    <span className="num">{origem.numero}</span>{origem.os_numero ? <> · <span className="num">{origem.os_numero}</span></> : ''}
                    {' · '}{dataBR(origem.os_data ?? origem.data_contato)} · {nomePraca(origem.praca_id)} · {marca(origem.marca_id)?.nome_curto}
                  </p>
                  <p className="mt-0.5 truncate text-[12.5px]">{origem.problema || 'serviço'}{origem.bairro ? ` · ${origem.bairro}` : ''}</p>
                </div>
                <button type="button" onClick={() => setOrigem(null)} className="shrink-0 text-[12.5px] font-semibold text-primary-ink hover:underline">trocar</button>
              </div>
            </div>
          ) : (
            <>
              <label className="relative block">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, telefone, nº do chamado ou da OS"
                  className={`${inputCls} pl-9`} data-testid="busca-retorno" />
              </label>
              <ul className="mt-2 flex max-h-[300px] flex-col gap-1 overflow-y-auto">
                {buscando && <li className="px-1 py-2 text-[12.5px] text-faint">procurando…</li>}
                {!buscando && resultados?.length === 0 && (
                  <li className="px-1 py-2 text-[12.5px] text-soft">Nada encontrado. Se o serviço não está no sistema, use “Não está”.</li>
                )}
                {resultados?.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => setOrigem(s)} className="w-full rounded-xl px-3 py-2 text-left transition-colors hover:bg-chip">
                      <p className="flex items-center gap-2 text-[13.5px] font-semibold">
                        <span className="truncate">{s.nome_contato || 'Sem nome'}</span>
                        {s.os_numero && <span className="num shrink-0 rounded-md bg-[color-mix(in_srgb,var(--positive)_12%,transparent)] px-1.5 text-[10.5px] font-bold text-positive">{s.os_numero}</span>}
                      </p>
                      <p className="truncate text-[12px] text-soft">
                        <span className="num">{s.numero}</span> · {dataBR(s.os_data ?? s.data_contato)} · {formataTelefone(s.telefone) || '—'} · {s.problema || 'serviço'}{s.bairro ? ` · ${s.bairro}` : ''} · {nomePraca(s.praca_id)}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ))}

          {modo === 'manual' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <p className="flex items-center gap-1.5 text-[12.5px] text-soft sm:col-span-2"><UserPlus size={14} /> Cliente do serviço (fica em {nomePraca(contexto.praca_id)} · {marca(contexto.marca_id)?.nome_curto})</p>
              <Campo label="Nome"><input value={m.nome} onChange={(e) => setM({ ...m, nome: e.target.value })} className={inputCls} data-testid="retorno-nome" /></Campo>
              <Campo label="Telefone"><input value={m.telefone} onChange={(e) => setM({ ...m, telefone: mascaraTelefone(e.target.value) })} inputMode="tel" className={`${inputCls} num`} /></Campo>
              <Campo label="Rua" className="sm:col-span-2"><input value={m.rua} onChange={(e) => setM({ ...m, rua: e.target.value })} className={inputCls} /></Campo>
              <Campo label="Nº"><input value={m.numero} onChange={(e) => setM({ ...m, numero: e.target.value })} className={inputCls} /></Campo>
              <Campo label="Bairro"><input value={m.bairro} onChange={(e) => setM({ ...m, bairro: e.target.value })} className={inputCls} /></Campo>
              <Campo label="Cidade"><input value={m.cidade} onChange={(e) => setM({ ...m, cidade: e.target.value })} className={inputCls} /></Campo>
              <Campo label="Serviço feito antes"><input value={m.problema} onChange={(e) => setM({ ...m, problema: e.target.value })} placeholder="ex.: pia da cozinha" className={inputCls} /></Campo>
            </div>
          )}
        </section>

        {/* agenda */}
        <section>
          <p className="mb-2 font-display text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">Quando</p>
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Data"><input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputCls} /></Campo>
            <Campo label="Hora (opcional)"><input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={inputCls} /></Campo>
          </div>
          <p className="mb-1.5 mt-3 text-[12px] font-medium text-soft">Técnico</p>
          <div className="flex flex-wrap gap-1.5">
            {[{ id: '', nome: 'A definir' }, ...tecnicos].map((t) => (
              <button key={t.id || 'nenhum'} type="button" onClick={() => setTecnicoId(t.id)} className={chip(tecnicoId === t.id)}>{t.nome}</button>
            ))}
          </div>
          <Campo label="Observação (opcional)" className="mt-3">
            <textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="O que o cliente relatou" className={textareaCls} />
          </Campo>
        </section>

        {erro && <p className="rounded-2xl bg-[color-mix(in_srgb,var(--negative)_10%,transparent)] px-3.5 py-2.5 text-[13px] text-negative" role="alert">{erro}</p>}
      </div>
    </Gaveta>
  )
}
