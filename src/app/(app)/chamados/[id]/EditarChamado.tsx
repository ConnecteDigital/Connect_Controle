'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { editarChamado } from '@/app/actions/chamados'
import { consultarCep } from '@/app/actions/clientes'
import { mascaraTelefone } from '@/lib/domain/telefone'
import { mascaraCep, limpaCep } from '@/lib/domain/cep'
import { Campo, btnPrimario, btnSecundario, inputCls } from '@/components/ui'
import type { Chamado } from '@/lib/types'

const CAMPOS = ['nome_contato', 'telefone', 'cep', 'logradouro', 'numero_endereco', 'complemento', 'bairro', 'cidade', 'uf', 'referencia', 'problema', 'observacoes'] as const
type CampoEdit = typeof CAMPOS[number]
const LABEL: Record<CampoEdit, string> = {
  nome_contato: 'Nome', telefone: 'Telefone', cep: 'CEP', logradouro: 'Rua', numero_endereco: 'Número', complemento: 'Complemento',
  bairro: 'Bairro', cidade: 'Cidade', uf: 'UF', referencia: 'Referência', problema: 'Problema', observacoes: 'Observações',
}

/** Edição rápida dos dados do chamado (qualquer atendente pode). */
export function EditarChamado({ chamado }: { chamado: Chamado }) {
  const router = useRouter()
  const [aberto, setAberto] = useState(false)
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [v, setV] = useState<Record<CampoEdit, string>>(
    Object.fromEntries(CAMPOS.map((c) => [c, (chamado[c] as string | null) ?? ''])) as Record<CampoEdit, string>,
  )
  const set = (c: CampoEdit, valor: string) => setV((x) => ({ ...x, [c]: valor }))

  async function aoCep(valor: string) {
    set('cep', mascaraCep(valor))
    if (limpaCep(valor).length !== 8) return
    const r = await consultarCep(valor)
    if (r.ok && r.data) setV((x) => ({ ...x, logradouro: r.data!.logradouro || x.logradouro, bairro: r.data!.bairro || x.bairro, cidade: r.data!.cidade, uf: r.data!.uf }))
  }

  if (!aberto) return <button type="button" className="text-xs underline" onClick={() => setAberto(true)}>Editar</button>

  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-black/40 p-4" onClick={() => setAberto(false)}>
      <div className="w-full max-w-2xl rounded-xl bg-[var(--surface)] p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-3 font-semibold">Editar chamado {chamado.numero}</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          {CAMPOS.map((c) => (
            <Campo key={c} label={LABEL[c]} className={c === 'observacoes' || c === 'logradouro' || c === 'referencia' ? 'sm:col-span-3' : ''}>
              {c === 'observacoes'
                ? <textarea rows={2} value={v[c]} onChange={(e) => set(c, e.target.value)} className={inputCls} />
                : <input value={v[c]} onChange={(e) => (c === 'cep' ? aoCep(e.target.value) : set(c, c === 'telefone' ? mascaraTelefone(e.target.value) : e.target.value))} className={inputCls} />}
            </Campo>
          ))}
        </div>
        {erro && <p className="mt-2 text-sm text-red-700">{erro}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setAberto(false)} className={btnSecundario}>Cancelar</button>
          <button type="button" disabled={pendente} className={btnPrimario}
            onClick={() => start(async () => {
              const campos = Object.fromEntries(CAMPOS.filter((c) => v[c] !== ((chamado[c] as string | null) ?? '')).map((c) => [c, v[c] || null]))
              if (!Object.keys(campos).length) return setAberto(false)
              const r = await editarChamado(chamado.id, campos)
              if (!r.ok) setErro(r.erro)
              else { setAberto(false); router.refresh() }
            })}>
            {pendente ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </div>
    </div>
  )
}
