'use client'

import { useEffect, useState, useTransition } from 'react'
import { motion } from 'motion/react'
import { Check, Copy, Download, ExternalLink, FileText, FlaskConical, Loader2, ReceiptText, TriangleAlert } from 'lucide-react'
import { emitirNota, prepararNota } from '@/app/actions/notas'
import { useToast } from '@/components/Toast'
import { Info, InfoGrade, PeekCabecalho, PeekCorpo, PeekSecao } from '@/components/peek'
import { btn, Campo, inputCls, textareaCls } from '@/components/ui'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import { mascaraCep } from '@/lib/domain/cep'
import { mascaraDoc, soDigitos, tipoDoc, valoresDaNota } from '@/lib/nfse/regras'
import type { OsNota } from '@/lib/db/financeiro'
import type { FormNota, NotaEmitida, OsParaNota } from '@/lib/db/notas'
import { Pilula } from '@/app/(app)/financeiro/comum'

export interface ResumoConfig {
  ambiente: 'homologacao' | 'producao'
  aliquota: number
  /** ISS retido quando o cliente é CNPJ desta cidade */
  retencao: { cidade: string; uf: string } | null
  certificado: 'sem' | 'vencido' | 'vencendo' | 'ok'
}

type Dados = { os: OsParaNota; notas: NotaEmitida[] }

export function PeekNota({ os, config, aoFechar }: { os: OsNota; config: ResumoConfig; aoFechar: () => void }) {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)

  useEffect(() => {
    let vivo = true
    prepararNota(os.os_id).then((r) => {
      if (!vivo) return
      if (r.ok) setDados(r.data)
      else setErroCarga(r.erro)
    })
    return () => { vivo = false }
  }, [os.os_id, versao])

  const emitida = dados?.notas.find((n) => n.status === 'emitida' && n.ambiente === config.ambiente) ?? null

  return (
    <>
      <PeekCabecalho
        titulo={emitida ? `Nota nº ${emitida.numero ?? '—'}` : 'Emitir nota fiscal'}
        sub={<><span className="num">{os.numero}</span> · {os.cliente ?? 'Cliente sem nome'} · <span className="num">{formataDinheiro(os.total)}</span></>}
        aoFechar={aoFechar}
      />
      <PeekCorpo>
        {erroCarga ? (
          <p className="px-[22px] text-[13px] text-negative">{erroCarga}</p>
        ) : !dados ? (
          <div className="flex items-center gap-2 px-[22px] py-6 text-[13px] text-soft"><Loader2 size={16} className="animate-spin" /> Abrindo a OS…</div>
        ) : emitida ? (
          <NotaPronta nota={emitida} />
        ) : (
          <Formulario key={versao} dados={dados} config={config} aoEmitir={() => { setDados(null); setVersao((v) => v + 1) }} />
        )}
      </PeekCorpo>
    </>
  )
}

/* ------------------------------------------------------------------ conferir e emitir */

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO']
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase().trim()

function mascaraDocDigitando(v: string): string {
  const d = soDigitos(v).slice(0, 14)
  if (d.length <= 11) {
    return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2')
  }
  return d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d{1,2})$/, '$1-$2')
}

export function Formulario({ dados, config, aoEmitir }: { dados: Dados; config: ResumoConfig; aoEmitir: () => void }) {
  const toast = useToast()
  const [f, setF] = useState<FormNota>(dados.os.form)
  const [erro, setErro] = useState<string | null>(dados.notas.find((n) => n.ambiente === config.ambiente && (n.status === 'erro' || n.status === 'processando'))?.mensagem ?? null)
  const [enviando, start] = useTransition()
  const t = f.tomador
  const tipo = tipoDoc(t.doc)
  const setT = (k: keyof FormNota['tomador'], v: string) => setF((x) => ({ ...x, tomador: { ...x.tomador, [k]: v } }))

  // palpite: empresa da mesma cidade do serviço retém (a emissão confere com a regra da prefeitura)
  const retido = tipo === 'cnpj' && !!norm(f.local_cidade) && norm(t.cidade) === norm(f.local_cidade) && t.uf.toUpperCase() === f.local_uf.toUpperCase()
  const { valorIss, liquido } = valoresDaNota(dados.os.total, retido, config.aliquota)
  const semCert = config.certificado === 'sem' || config.certificado === 'vencido'
  const teste = config.ambiente === 'homologacao'

  const emitir = () => {
    setErro(null)
    start(async () => {
      const r = await emitirNota(dados.os.os_id, f)
      if (!r.ok) { setErro(r.erro); return }
      toast(`Nota nº ${r.data.numero} emitida${teste ? ' (teste)' : ''}.`)
      aoEmitir()
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {/* valor */}
      <div className="mx-3.5 flex items-end justify-between gap-3 rounded-[20px] bg-surface-2 px-4 py-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
        <div>
          <p className="text-[11.5px] text-faint">Valor da nota</p>
          <p className="num font-display text-[28px] font-bold leading-none tracking-[-0.03em]">{formataDinheiro(dados.os.total)}</p>
        </div>
        {teste && <Pilula cor="var(--warning)" className="!h-[24px] text-[11.5px]"><FlaskConical size={12} /> Teste</Pilula>}
      </div>

      <PeekSecao titulo="Cliente (tomador)">
        <div className="grid grid-cols-2 gap-3 px-[22px]">
          <Campo label="CPF ou CNPJ" className="col-span-2" dica={
            tipo === 'cpf' ? 'Pessoa física: vai só nome e CPF.' : tipo === 'cnpj' ? 'Empresa: precisa do endereço completo.' : tipo === 'nenhum' ? 'Sem documento a nota sai sem tomador identificado.' : <span className="text-negative">Número inválido. Confira os dígitos.</span>
          }>
            <input inputMode="numeric" className={`${inputCls} num`} placeholder="000.000.000-00" value={t.doc} data-testid="nota-doc"
              onChange={(e) => setT('doc', mascaraDocDigitando(e.target.value))} />
          </Campo>
          <Campo label="Nome / razão social" className="col-span-2">
            <input className={inputCls} value={t.nome} onChange={(e) => setT('nome', e.target.value)} data-testid="nota-nome" />
          </Campo>
          {tipo === 'cnpj' && (
            <>
              <Campo label="CEP"><input inputMode="numeric" className={`${inputCls} num`} value={mascaraCep(t.cep)} onChange={(e) => setT('cep', e.target.value)} /></Campo>
              <Campo label="Número"><input className={inputCls} value={t.numero} onChange={(e) => setT('numero', e.target.value)} /></Campo>
              <Campo label="Rua" className="col-span-2"><input className={inputCls} value={t.logradouro} onChange={(e) => setT('logradouro', e.target.value)} /></Campo>
              <Campo label="Complemento"><input className={inputCls} value={t.complemento} onChange={(e) => setT('complemento', e.target.value)} /></Campo>
              <Campo label="Bairro"><input className={inputCls} value={t.bairro} onChange={(e) => setT('bairro', e.target.value)} /></Campo>
              <Campo label="Cidade"><input className={inputCls} value={t.cidade} onChange={(e) => setT('cidade', e.target.value)} /></Campo>
              <Campo label="UF">
                <select className={inputCls} value={t.uf.toUpperCase()} onChange={(e) => setT('uf', e.target.value)}>
                  <option value="">—</option>
                  {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </Campo>
              <Campo label="E-mail (opcional)" className="col-span-2"><input type="email" className={inputCls} value={t.email} onChange={(e) => setT('email', e.target.value)} /></Campo>
            </>
          )}
        </div>
      </PeekSecao>

      <PeekSecao titulo="Serviço">
        <div className="grid grid-cols-[minmax(0,1fr)_88px] gap-3 px-[22px]">
          <Campo label="Cidade onde o serviço foi feito">
            <input className={inputCls} value={f.local_cidade} onChange={(e) => setF((x) => ({ ...x, local_cidade: e.target.value }))} />
          </Campo>
          <Campo label="UF">
            <select className={inputCls} value={f.local_uf.toUpperCase()} onChange={(e) => setF((x) => ({ ...x, local_uf: e.target.value }))}>
              <option value="">—</option>
              {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </Campo>
          <Campo label="Descrição que vai na nota" className="col-span-2" dica={<span className="num">{f.descricao.length}/2000</span>}>
            <textarea rows={7} className={`${textareaCls} text-[13px]`} value={f.descricao} maxLength={2000} data-testid="nota-descricao"
              onChange={(e) => setF((x) => ({ ...x, descricao: e.target.value }))} />
          </Campo>
        </div>
      </PeekSecao>

      <PeekSecao titulo="ISS">
        <div className="mx-3.5 rounded-[20px] bg-surface-2 px-4 py-3 shadow-[inset_0_0_0_1px_var(--border)]">
          {retido ? (
            <>
              <p className="text-[13.5px] font-semibold">Retido pelo cliente · {config.aliquota.toLocaleString('pt-BR')}%</p>
              <p className="mt-0.5 text-[12.5px] text-soft">Empresa de {f.local_cidade.trim()}, onde o serviço foi feito: o cliente desconta <b className="num font-semibold text-fg">{formataDinheiro(valorIss)}</b> de ISS. Valor líquido <b className="num font-semibold text-fg">{formataDinheiro(liquido)}</b>.</p>
            </>
          ) : (
            <>
              <p className="text-[13.5px] font-semibold">Não retido</p>
              <p className="mt-0.5 text-[12.5px] text-soft">{tipo === 'cnpj' ? 'Empresa de outra cidade' : 'Pessoa física'}: o ISS vai no Simples. Valor líquido <b className="num font-semibold text-fg">{formataDinheiro(liquido)}</b>.</p>
            </>
          )}
        </div>
        <p className="mx-3.5 mt-1.5 px-1 text-[11.5px] text-soft">Se a prefeitura da cidade do serviço tiver outra regra de retenção, a nota sai pela regra dela.</p>
      </PeekSecao>

      {erro && (
        <div className="mx-3.5 flex items-start gap-2.5 rounded-[18px] px-4 py-3 text-[12.5px] leading-snug text-negative shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--negative)_30%,transparent)]" role="alert" data-testid="nota-erro">
          <TriangleAlert size={15} className="mt-px shrink-0" />
          <span className="min-w-0 break-words">{erro}</span>
        </div>
      )}

      <div className="px-3.5">
        <button type="button" onClick={emitir} disabled={enviando || semCert || tipo === 'invalido'} className={`${btn.primario} ${btn.grande} w-full`} data-testid="emitir-nota">
          {enviando ? <><Loader2 size={17} className="animate-spin" /> Emitindo na Receita…</> : <><ReceiptText size={17} /> {teste ? 'Emitir nota de teste' : 'Emitir nota fiscal'}</>}
        </button>
        <p className="mt-2 text-center text-[11.5px] text-faint">
          {semCert ? 'Sem certificado digital válido não dá para emitir.' : 'Confira os dados: depois de emitida, a nota só pode ser cancelada.'}
        </p>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ nota pronta */

function chaveEmBlocos(c: string) {
  return c.replace(/(\d{4})(?=\d)/g, '$1 ')
}

export function NotaPronta({ nota }: { nota: NotaEmitida }) {
  const toast = useToast()
  const pdf = `/api/notas/${nota.id}/pdf`
  const teste = nota.ambiente === 'homologacao'
  const quando = nota.emitida_em ? new Date(nota.emitida_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'
  const copiar = () => {
    if (!nota.chave_acesso) return
    navigator.clipboard?.writeText(nota.chave_acesso).then(() => toast('Chave copiada.'), () => toast('Não deu para copiar.', { tipo: 'erro' }))
  }

  return (
    <div className="flex flex-col gap-4">
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}
        className="mx-3.5 rounded-[20px] bg-surface-2 px-4 py-4 shadow-[inset_0_0_0_1px_var(--border)]">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--st-executado)_16%,transparent)] text-[color:var(--st-executado)]"><Check size={20} strokeWidth={2.6} /></span>
          <div className="min-w-0">
            <p className="font-display text-[17px] font-bold tracking-[-0.02em]">Nota emitida{teste ? ' (teste)' : ''}</p>
            <p className="text-[12.5px] text-soft">{quando}</p>
          </div>
          {teste && <Pilula cor="var(--warning)" className="ml-auto !h-[24px] text-[11.5px]">Sem valor fiscal</Pilula>}
        </div>
        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <a href={pdf} target="_blank" rel="noreferrer" className={`${btn.primario} w-full`} data-testid="nota-pdf"><FileText size={16} /> Abrir PDF</a>
          <a href={`${pdf}?baixar=1`} className={`${btn.secundario} w-full`}><Download size={16} /> Baixar</a>
        </div>
      </motion.div>

      <InfoGrade>
        <Info rotulo="Número">{nota.numero ?? '—'}</Info>
        <Info rotulo="DPS">{nota.serie}/{nota.numero_dps}</Info>
        <Info rotulo="Cliente" largo>{nota.tomador_nome ?? '—'}{nota.tomador_doc ? <span className="num text-soft"> · {mascaraDoc(nota.tomador_doc)}</span> : null}</Info>
        <Info rotulo="Valor"><span className="num">{formataDinheiro(nota.valor)}</span></Info>
        <Info rotulo="ISS">{nota.iss_retido ? <span className="num">Retido · {formataDinheiro(nota.valor_iss)}</span> : 'Não retido'}</Info>
        <Info rotulo="Líquido"><span className="num">{formataDinheiro(nota.valor_liquido ?? nota.valor)}</span></Info>
        <Info rotulo="Local do serviço">{nota.local_nome ?? '—'}</Info>
      </InfoGrade>

      {nota.chave_acesso && (
        <PeekSecao titulo="Chave de acesso" acao={
          <button type="button" onClick={copiar} className={`${btn.fantasma} ${btn.pequeno}`}><Copy size={13} /> Copiar</button>
        }>
          <p className="num break-all px-[22px] font-mono text-[12.5px] leading-relaxed">{chaveEmBlocos(nota.chave_acesso)}</p>
          {!teste && (
            <a href={`https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${nota.chave_acesso}`} target="_blank" rel="noreferrer"
              className="mx-[22px] mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-soft hover:text-fg">
              <ExternalLink size={13} /> Ver na consulta pública da Receita
            </a>
          )}
        </PeekSecao>
      )}

      {nota.descricao && (
        <PeekSecao titulo="Descrição">
          <p className="whitespace-pre-wrap px-[22px] text-[12.5px] leading-relaxed text-soft">{nota.descricao}</p>
        </PeekSecao>
      )}
    </div>
  )
}

