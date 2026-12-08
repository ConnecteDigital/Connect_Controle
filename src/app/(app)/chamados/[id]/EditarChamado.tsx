'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { dividirServico, editarChamado } from '@/app/actions/chamados'
import { consultarCep } from '@/app/actions/clientes'
import { mascaraTelefone } from '@/lib/domain/telefone'
import { mascaraCep, limpaCep } from '@/lib/domain/cep'
import { Campo, btn, inputCls, textareaCls } from '@/components/ui'
import { Gaveta } from '@/components/Gaveta'
import { Pencil } from 'lucide-react'
import type { Chamado } from '@/lib/types'

const CAMPOS = ['nome_contato', 'telefone', 'cep', 'logradouro', 'numero_endereco', 'complemento', 'bairro', 'cidade', 'uf', 'referencia', 'localizacao', 'problema', 'observacoes'] as const
type CampoEdit = typeof CAMPOS[number]
const LABEL: Record<CampoEdit, string> = {
  nome_contato: 'Nome', telefone: 'Telefone', cep: 'CEP', logradouro: 'Rua', numero_endereco: 'Número', complemento: 'Complemento',
  bairro: 'Bairro', cidade: 'Cidade', uf: 'UF', referencia: 'Referência', localizacao: 'Localização exata (link do mapa)', problema: 'Problema', observacoes: 'Observações',
}

/** Edição rápida dos dados do chamado (qualquer atendente pode). */
export function EditarChamado({ chamado, tecnicos = [], os = null }: {
  chamado: Chamado
  tecnicos?: { id: string; nome: string }[]
  /** OS do chamado (se já tem): permite marcar o serviço dividido com outro técnico */
  os?: { id: string; tecnico_id: string | null; tecnico2_id: string | null } | null
}) {
  const router = useRouter()
  const [aberto, setAberto] = useState(false)
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [v, setV] = useState<Record<CampoEdit, string>>(
    Object.fromEntries(CAMPOS.map((c) => [c, (chamado[c] as string | null) ?? ''])) as Record<CampoEdit, string>,
  )
  const set = (c: CampoEdit, valor: string) => setV((x) => ({ ...x, [c]: valor }))
  const [tecnicoId, setTecnicoId] = useState(chamado.tecnico_id ?? '')
  const [tecnico2Id, setTecnico2Id] = useState(os?.tecnico2_id ?? '')
  const responsavelOs = os?.tecnico_id ?? tecnicoId

  async function aoCep(valor: string) {
    set('cep', mascaraCep(valor))
    if (limpaCep(valor).length !== 8) return
    const r = await consultarCep(valor)
    if (r.ok && r.data) setV((x) => ({ ...x, logradouro: r.data!.logradouro || x.logradouro, bairro: r.data!.bairro || x.bairro, cidade: r.data!.cidade, uf: r.data!.uf }))
  }

  function salvar() {
    start(async () => {
      const campos: Record<string, string | null> = Object.fromEntries(CAMPOS.filter((c) => v[c] !== ((chamado[c] as string | null) ?? '')).map((c) => [c, v[c] || null]))
      if (tecnicoId !== (chamado.tecnico_id ?? '')) campos.tecnico_id = tecnicoId || null
      const mudouDivisao = !!os && tecnico2Id !== (os.tecnico2_id ?? '')
      if (!Object.keys(campos).length && !mudouDivisao) return setAberto(false)
      if (Object.keys(campos).length) {
        const r = await editarChamado(chamado.id, campos)
        if (!r.ok) return setErro(r.erro)
      }
      if (os && mudouDivisao) {
        const r = await dividirServico(chamado.id, os.id, tecnico2Id || null)
        if (!r.ok) return setErro(r.erro)
      }
      setAberto(false); router.refresh()
    })
  }

  return (
    <>
      <button type="button" className={btn.icone + ' size-8'} onClick={() => setAberto(true)} aria-label="Editar dados" title="Editar dados">
        <Pencil size={14} />
      </button>
      <Gaveta aberta={aberto} aoFechar={() => setAberto(false)} titulo="Editar chamado" sub={<span className="num">{chamado.numero}</span>} largura="max-w-[620px]"
        rodape={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAberto(false)} className={btn.fantasma}>Cancelar</button>
            <button type="button" disabled={pendente} className={btn.primario} onClick={salvar}>{pendente ? 'Salvando…' : 'Salvar'}</button>
          </div>
        }>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-6 sm:grid-cols-3">
          <Campo label="Técnico" className="sm:col-span-3" dica="Pode deixar a definir e escolher depois (ou na hora de fazer a OS).">
            <select value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)} className={inputCls} data-testid="editar-tecnico">
              <option value="">A definir</option>
              {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </select>
          </Campo>
          {os && (
            <Campo label="Dividiu o serviço com" className="sm:col-span-3"
              dica={tecnico2Id ? 'Metade do valor da OS pra cada · cada um ganha a própria comissão' : !tecnicos.some((t) => t.id !== responsavelOs) ? 'Nenhum outro técnico ativo nesta praça. O gestor cadastra ou ativa em Técnicos.' : 'Se outro técnico dividiu esse serviço, escolha aqui.'}>
              <select value={tecnico2Id} onChange={(e) => setTecnico2Id(e.target.value)} className={inputCls} data-testid="editar-tecnico2">
                <option value="">Ninguém (só o responsável)</option>
                {tecnicos.filter((t) => t.id !== responsavelOs).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </Campo>
          )}
          {CAMPOS.map((c) => (
            <Campo key={c} label={LABEL[c]} dica={c === 'localizacao' ? 'A localização que o cliente mandou no WhatsApp (link ou coordenadas). Vai no romaneio no lugar da busca pelo endereço.' : undefined} className={c === 'observacoes' || c === 'logradouro' || c === 'referencia' || c === 'localizacao' || c === 'nome_contato' || c === 'problema' ? 'sm:col-span-3' : ''}>
              {c === 'observacoes'
                ? <textarea rows={3} value={v[c]} onChange={(e) => set(c, e.target.value)} className={textareaCls} />
                : <input value={v[c]} placeholder={c === 'localizacao' ? 'cole o link do mapa ou -15.6181, -55.9957' : undefined} onChange={(e) => (c === 'cep' ? aoCep(e.target.value) : set(c, c === 'telefone' ? mascaraTelefone(e.target.value) : e.target.value))} className={inputCls} />}
            </Campo>
          ))}
          {erro && <p className="rounded-2xl bg-[color-mix(in_srgb,var(--negative)_10%,transparent)] px-3.5 py-2.5 text-[13px] text-negative sm:col-span-3" role="alert">{erro}</p>}
        </div>
      </Gaveta>
    </>
  )
}
