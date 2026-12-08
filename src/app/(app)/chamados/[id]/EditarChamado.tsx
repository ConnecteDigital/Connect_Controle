'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { editarChamado, tecnicosDaOs } from '@/app/actions/chamados'
import { EscolhaTecnicos } from '@/components/chamado/EscolhaTecnicos'
import { listaTecnicos } from '@/lib/domain/tecnicos'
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
  // técnicos (até 2): com OS, valem os da OS
  const inicial = os ? listaTecnicos(os.tecnico_id, os.tecnico2_id) : listaTecnicos(chamado.tecnico_id, chamado.tecnico2_id)
  const [tecs, setTecs] = useState<string[]>(inicial)

  async function aoCep(valor: string) {
    set('cep', mascaraCep(valor))
    if (limpaCep(valor).length !== 8) return
    const r = await consultarCep(valor)
    if (r.ok && r.data) setV((x) => ({ ...x, logradouro: r.data!.logradouro || x.logradouro, bairro: r.data!.bairro || x.bairro, cidade: r.data!.cidade, uf: r.data!.uf }))
  }

  function salvar() {
    start(async () => {
      const campos: Record<string, string | null> = Object.fromEntries(CAMPOS.filter((c) => v[c] !== ((chamado[c] as string | null) ?? '')).map((c) => [c, v[c] || null]))
      const t1 = tecs[0] ?? null
      const t2 = tecs[1] ?? null
      if (t1 !== (chamado.tecnico_id ?? null)) campos.tecnico_id = t1
      if (t2 !== (chamado.tecnico2_id ?? null)) campos.tecnico2_id = t2
      const mudouOs = !!os && tecs.join() !== inicial.join()
      if (!Object.keys(campos).length && !mudouOs) return setAberto(false)
      if (Object.keys(campos).length) {
        const r = await editarChamado(chamado.id, campos)
        if (!r.ok) return setErro(r.erro)
      }
      // chamado com OS: os técnicos da OS (comissão) acompanham
      if (os && mudouOs) {
        const r = await tecnicosDaOs(chamado.id, os.id, t1, t2)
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
          <div className="sm:col-span-3">
            <p className="mb-1.5 text-[12px] font-medium text-soft">Técnico <span className="font-normal text-faint">· toque em até 2</span></p>
            <EscolhaTecnicos tecnicos={tecnicos} valor={tecs} aoMudar={setTecs} aDefinir testid="editar-tecnico" />
            {!os && tecs.length === 0 && <p className="mt-1.5 text-[11.5px] text-faint">Pode deixar a definir e escolher depois (ou na hora de fazer a OS).</p>}
          </div>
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
