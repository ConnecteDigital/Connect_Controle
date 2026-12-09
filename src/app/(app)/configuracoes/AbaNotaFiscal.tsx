'use client'

import { useRef, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Building2, FileKey2, FlaskConical, Loader2, Lock, ReceiptText, ShieldCheck, Upload } from 'lucide-react'
import { salvarAjustesNota, salvarCertificado } from '@/app/actions/notas'
import { useToast } from '@/components/Toast'
import { btn, Campo, inputCls, Segmentado, segItem } from '@/components/ui'
import { mascaraDoc } from '@/lib/nfse/regras'
import type { ConfigNota } from '@/lib/db/notas'

const dataBr = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—')

export function AbaNotaFiscal({ config, hoje }: { config: ConfigNota | null; hoje: string }) {
  if (!config) {
    return <p className="rounded-[26px] bg-surface p-6 text-[13.5px] text-soft shadow-sombra">A nota fiscal ainda não foi configurada para esta empresa.</p>
  }
  return (
    <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-3.5">
        <Certificado config={config} agora={new Date(`${hoje}T12:00:00-03:00`).getTime()} />
        <Ajustes config={config} />
      </div>
      <Prestador config={config} />
    </div>
  )
}

function Cartao({ icone, titulo, sub, children }: { icone: ReactNode; titulo: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[26px] bg-surface p-5 shadow-sombra sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-chip text-soft">{icone}</span>
        <div className="min-w-0">
          <h2 className="font-display text-[18px] font-bold tracking-[-0.02em]">{titulo}</h2>
          {sub && <p className="mt-0.5 text-[12.5px] text-soft">{sub}</p>}
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  )
}

function Certificado({ config, agora }: { config: ConfigNota; agora: number }) {
  const toast = useToast()
  const router = useRouter()
  const form = useRef<HTMLFormElement>(null)
  const [arquivo, setArquivo] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, start] = useTransition()
  const validade = config.cert_validade ? new Date(config.cert_validade) : null
  const dias = validade ? Math.floor((validade.getTime() - agora) / 86400_000) : null
  const situacao = !validade ? 'sem' : dias! < 0 ? 'vencido' : dias! < 30 ? 'vencendo' : 'ok'

  const enviar = (fd: FormData) => {
    setErro(null)
    start(async () => {
      const r = await salvarCertificado(fd)
      if (!r.ok) { setErro(r.erro); return }
      form.current?.reset()
      setArquivo(null)
      toast('Certificado guardado.')
      router.refresh()
    })
  }

  return (
    <Cartao icone={<FileKey2 size={18} />} titulo="Certificado digital (A1)"
      sub="O arquivo .pfx e a senha que a empresa mandou. Ficam guardados criptografados: ninguém vê, nem você depois de salvar.">
      {/* situação */}
      <div className="rounded-[20px] bg-surface-2 px-4 py-3.5 shadow-[inset_0_0_0_1px_var(--border)]">
        {situacao === 'sem' ? (
          <p className="text-[13px] text-soft"><b className="font-semibold text-fg">Nenhum certificado enviado.</b> Sem ele as atendentes não conseguem emitir.</p>
        ) : (
          <div className="flex items-start gap-3">
            <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full ${situacao === 'vencido' ? 'text-negative' : 'text-[color:var(--st-executado)]'}`}
              style={{ background: `color-mix(in srgb, ${situacao === 'vencido' ? 'var(--negative)' : 'var(--st-executado)'} 14%, transparent)` }}>
              <ShieldCheck size={16} />
            </span>
            <div className="min-w-0 text-[12.5px] text-soft">
              <p className="truncate text-[13.5px] font-semibold text-fg">{config.cert_titular}</p>
              <p className="num">CNPJ {mascaraDoc(config.cert_cnpj ?? '')} · enviado em {dataBr(config.cert_enviado_em)}</p>
              <p className={situacao === 'vencido' ? 'font-semibold text-negative' : situacao === 'vencendo' ? 'font-semibold text-[color:var(--warning)]' : ''}>
                {situacao === 'vencido' ? `Venceu em ${dataBr(config.cert_validade)}` : `Vale até ${dataBr(config.cert_validade)}${situacao === 'vencendo' ? ` · faltam ${dias} dias` : ''}`}
              </p>
            </div>
          </div>
        )}
      </div>

      <form ref={form} action={enviar} className="mt-4 grid gap-3">
        <label className={`flex h-12 cursor-pointer items-center gap-3 rounded-xl px-3.5 text-[13.5px] shadow-[inset_0_0_0_1.5px_var(--border-strong)] transition-colors hover:bg-hover ${arquivo ? 'text-fg' : 'text-soft'}`}>
          <Upload size={16} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">{arquivo ?? (situacao === 'sem' ? 'Escolher o arquivo .pfx' : 'Trocar por outro arquivo .pfx')}</span>
          <input type="file" name="arquivo" accept=".pfx,.p12,application/x-pkcs12" className="sr-only" data-testid="cert-arquivo"
            onChange={(e) => setArquivo(e.target.files?.[0]?.name ?? null)} />
        </label>
        <Campo label="Senha do certificado">
          <input type="password" name="senha" autoComplete="off" className={inputCls} data-testid="cert-senha" />
        </Campo>
        {erro && <p className="text-[12.5px] font-medium text-negative" role="alert">{erro}</p>}
        <button type="submit" disabled={enviando || !arquivo} className={`${btn.tinta} w-full sm:w-auto sm:justify-self-start`}>
          {enviando ? <><Loader2 size={16} className="animate-spin" /> Conferindo…</> : <><Lock size={15} /> Guardar certificado</>}
        </button>
        <p className="text-[11.5px] text-faint">O sistema confere a senha, se o CNPJ é o da empresa e a validade antes de guardar.</p>
      </form>
    </Cartao>
  )
}

function Ajustes({ config }: { config: ConfigNota }) {
  const toast = useToast()
  const router = useRouter()
  const [amb, setAmb] = useState(config.ambiente)
  const [fone, setFone] = useState(config.fone ?? '')
  const [email, setEmail] = useState(config.email ?? '')
  const [aliq, setAliq] = useState(String(config.aliquota_iss).replace('.', ','))
  const [reter, setReter] = useState(config.reter_iss)
  const [salvando, start] = useTransition()
  const mudou = amb !== config.ambiente || fone !== (config.fone ?? '') || email !== (config.email ?? '') || aliq !== String(config.aliquota_iss).replace('.', ',') || reter !== config.reter_iss

  const salvar = () => {
    if (amb === 'producao' && config.ambiente !== 'producao' &&
      !window.confirm('Passar para PRODUÇÃO? A partir daí as notas emitidas valem de verdade na Receita.')) return
    start(async () => {
      const r = await salvarAjustesNota({ ambiente: amb, fone, email, aliquota_iss: Number(aliq.replace(',', '.')), reter_iss: reter })
      if (!r.ok) { toast(r.erro, { tipo: 'erro' }); return }
      toast('Ajustes salvos.')
      router.refresh()
    })
  }

  return (
    <Cartao icone={<ReceiptText size={18} />} titulo="Emissão" sub="Comece no modo teste: a nota vai para o ambiente de testes da Receita e não vale. Deu certo? Passe para produção.">
      <p className="mb-2 text-[12px] font-medium text-soft">Ambiente</p>
      <Segmentado>
        <button type="button" className={segItem(amb === 'homologacao')} onClick={() => setAmb('homologacao')}><FlaskConical size={13} className="mr-1.5" /> Teste</button>
        <button type="button" className={segItem(amb === 'producao')} onClick={() => setAmb('producao')} data-testid="amb-producao">Produção (vale de verdade)</button>
      </Segmentado>
      <p className="mb-2 mt-4 text-[12px] font-medium text-soft">Retenção do ISS</p>
      <Segmentado>
        <button type="button" className={segItem(reter === 'nunca')} onClick={() => setReter('nunca')}>Nunca reter</button>
        <button type="button" className={segItem(reter === 'prefeitura')} onClick={() => setReter('prefeitura')}>Seguir a prefeitura</button>
      </Segmentado>
      <p className="mt-1.5 text-[11.5px] text-soft">{reter === 'nunca' ? 'Orientação do contador: nenhuma nota retém ISS, nem de empresa. Se a prefeitura exigir, a emissão para e avisa.' : 'Empresa retém; se a prefeitura tiver outra regra, a nota sai pela regra dela.'}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_110px]">
        <Campo label="Telefone na nota"><input inputMode="tel" className={`${inputCls} num`} value={fone} onChange={(e) => setFone(e.target.value)} /></Campo>
        <Campo label="E-mail na nota"><input type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} /></Campo>
        <Campo label="ISS retido (%)"><input inputMode="decimal" className={`${inputCls} num`} value={aliq} onChange={(e) => setAliq(e.target.value)} /></Campo>
      </div>
      <button type="button" disabled={!mudou || salvando} onClick={salvar} className={`${btn.primario} mt-4`}>
        {salvando ? <Loader2 size={16} className="animate-spin" /> : null} Salvar ajustes
      </button>
    </Cartao>
  )
}

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-2.5 text-[13px] last:border-0">
      <span className="shrink-0 text-soft">{rotulo}</span>
      <span className="min-w-0 text-right font-medium">{children}</span>
    </div>
  )
}

function Prestador({ config }: { config: ConfigNota }) {
  return (
    <Cartao icone={<Building2 size={18} />} titulo="Quem emite" sub="Dados fixos, iguais aos das notas que a empresa já emite pelo site do governo.">
      <Linha rotulo="Razão social">{config.razao_social}</Linha>
      <Linha rotulo="CNPJ"><span className="num">{mascaraDoc(config.cnpj)}</span></Linha>
      <Linha rotulo="Endereço">{[config.logradouro, config.numero, config.bairro].filter(Boolean).join(', ')} · {config.cidade}/{config.uf}</Linha>
      <Linha rotulo="Simples Nacional">ME/EPP · apuração pelo SN</Linha>
      <Linha rotulo="Serviço"><span className="num">07.13.01</span> · dedetização, higienização…</Linha>
      <Linha rotulo="NBS"><span className="num">1.1803.21.00</span></Linha>
      <Linha rotulo="ISS retido">{config.reter_iss === 'nunca' ? 'Nunca (orientação do contador)' : 'Cliente empresa, ou como a prefeitura mandar'}</Linha>
      <Linha rotulo="Série da DPS"><span className="num">{config.serie}</span> <span className="text-faint">(o emissor do gov usa 70000)</span></Linha>
    </Cartao>
  )
}
