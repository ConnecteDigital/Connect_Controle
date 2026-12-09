'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao, NaoAutorizado } from '@/lib/sessao'
import { carregarConfigNota, notasDaOs, osParaNota, type FormNota, type NotaEmitida, type OsParaNota } from '@/lib/db/notas'
import { abreCertificado, certificadoGuardado, cifraCertificado, ErroCertificado } from '@/lib/nfse/certificado'
import { dataHoraBrasilia, montaDps, type Leiaute } from '@/lib/nfse/dps'
import { assinaDps, enviaDps, notaDaDps, SemResposta, type NfseAutorizada } from '@/lib/nfse/sefin'
import { issRetido, soDigitos, tipoDoc, valoresDaNota } from '@/lib/nfse/regras'
import { codigoIbge } from '@/lib/nfse/danfse/ibge-municipalities'
import { executa, type Resultado } from './resultado'

const PODE_EMITIR = ['master', 'atendente', 'financeiro']

async function sessaoEmissora() {
  const s = await exigeSessao()
  if (!PODE_EMITIR.includes(s.profile.papel)) throw new NaoAutorizado('Seu usuário não emite nota.')
  return s
}

const atualiza = () => { revalidatePath('/notas'); revalidatePath('/os') }

/** Abre a OS para conferir antes de emitir. */
export async function prepararNota(osId: string): Promise<Resultado<{ os: OsParaNota; notas: NotaEmitida[] }>> {
  return executa(async () => {
    await sessaoEmissora()
    const sb = await createClient()
    const [os, notas] = await Promise.all([osParaNota(sb, osId), notasDaOs(sb, osId)])
    return { os, notas }
  })
}


/** Confere o formulário e calcula o que vai na nota (o servidor é quem decide o ISS). */
function conferir(f: FormNota, reterIss: 'nunca' | 'prefeitura') {
  const t = f.tomador
  const nome = t.nome.trim()
  if (!nome) throw new Error('Falta o nome do cliente (tomador).')
  // cadastro feito só com o telefone ("Cliente 27999868567"): pede o nome de verdade
  if (/^(cliente|contato|lead)?\s*[\d\s()+-]{6,}$/i.test(nome)) throw new Error('O nome do cliente está só com o telefone. Coloque o nome de verdade (ou a razão social) antes de emitir.')
  const tipo = tipoDoc(t.doc)
  if (tipo === 'invalido') throw new Error('CPF/CNPJ do cliente inválido. Confira os números.')
  const localIbge = codigoIbge(f.local_cidade, f.local_uf)
  if (!localIbge) throw new Error(`Não achei a cidade do serviço "${f.local_cidade}/${f.local_uf}". Confira o nome e a UF.`)
  let endereco = null
  let tomadorIbge: string | undefined
  if (tipo === 'cnpj') {
    tomadorIbge = codigoIbge(t.cidade, t.uf)
    if (!tomadorIbge) throw new Error(`Empresa: não achei a cidade "${t.cidade}/${t.uf}" do endereço do cliente.`)
    if (soDigitos(t.cep).length !== 8) throw new Error('Empresa: falta o CEP do cliente (8 números).')
    if (!t.logradouro.trim() || !t.numero.trim() || !t.bairro.trim()) throw new Error('Empresa: preencha rua, número e bairro do cliente.')
    endereco = { ibge: tomadorIbge, cep: t.cep, logradouro: t.logradouro, numero: t.numero, complemento: t.complemento || null, bairro: t.bairro }
  }
  const descricao = f.descricao.trim()
  if (descricao.length < 10) throw new Error('Escreva a descrição do serviço.')
  if (descricao.length > 2000) throw new Error('A descrição passou de 2.000 letras. Resuma um pouco.')
  // orientação do contador: não reter de ninguém (a não ser que mudem para seguir a prefeitura)
  const retido = reterIss === 'prefeitura' && issRetido(t.doc)
  return { tipo, nome, endereco, tomadorIbge, localIbge, descricao, retido }
}

type ValoresIss = { iss_retido: boolean; aliquota: number | null; valor_iss: number; valor_liquido: number }

async function gravaEmitida(sb: Awaited<ReturnType<typeof createClient>>, notaId: string, dpsId: string, n: NfseAutorizada, iss?: ValoresIss) {
  const { error } = await sb.rpc('nfse_resultado', { p_nota: notaId, p: { status: 'emitida', dps_id: dpsId, numero: n.numero, chave_acesso: n.chave, xml: n.xml, emitida_em: n.emitidaEm, ...iss } })
  if (error) throw new Error(`A nota saiu (nº ${n.numero}), mas não consegui gravar no sistema: ${error.message}`)
}

async function gravaErro(sb: Awaited<ReturnType<typeof createClient>>, notaId: string, status: 'erro' | 'processando', mensagem: string, dpsId?: string) {
  await sb.rpc('nfse_resultado', { p_nota: notaId, p: { status, mensagem, ...(dpsId ? { dps_id: dpsId } : {}) } })
}

/**
 * Emite a nota da OS: confere, reserva o número da DPS, assina, envia e
 * guarda o XML. Envio sem resposta fica "processando"; na próxima tentativa
 * o sistema pergunta à Receita se aquela DPS virou nota antes de mandar outra.
 */
export async function emitirNota(osId: string, form: FormNota): Promise<Resultado<{ id: string; numero: string; ambiente: string }>> {
  return executa(async () => {
    await sessaoEmissora()
    const sb = await createClient()
    const cfg = await carregarConfigNota(sb)
    if (!cfg) throw new Error('Nota fiscal não configurada.')
    const { data: cifrado, error: eCert } = await sb.rpc('nfse_certificado')
    if (eCert) throw new Error(eCert.message)
    if (!cifrado) throw new Error('O certificado digital ainda não foi enviado. Peça ao master: Configurações → Nota fiscal.')
    let cert
    try { cert = certificadoGuardado(cifrado as string) } catch (e) { throw new Error(e instanceof Error ? e.message : 'Certificado inválido.') }
    if (cert.validoAte.getTime() < Date.now()) throw new Error('O certificado digital venceu. O master precisa enviar o novo em Configurações → Nota fiscal.')

    const ambiente = cfg.ambiente

    // tentativa anterior sem resposta: confere na Receita antes de mandar de novo
    const pendentes = (await notasDaOs(sb, osId)).filter((n) => n.status === 'processando' && n.ambiente === ambiente)
    for (const p of pendentes) {
      const { data: linha } = await sb.from('notas_fiscais').select('dps_id').eq('id', p.id).maybeSingle()
      const dpsId = (linha as { dps_id: string | null } | null)?.dps_id
      if (dpsId) {
        const achada = await notaDaDps(ambiente, dpsId, cert).catch((e) => { throw new Error(`Ainda sem resposta da Receita sobre o envio anterior (${e instanceof Error ? e.message : 'erro'}). Tente de novo em alguns minutos.`) })
        if (achada) {
          await gravaEmitida(sb, p.id, dpsId, achada)
          atualiza()
          return { id: p.id, numero: achada.numero, ambiente }
        }
      }
      await gravaErro(sb, p.id, 'erro', 'O envio anterior não chegou à Receita.')
    }

    const c = conferir(form, cfg.reter_iss)
    const os = await osParaNota(sb, osId)
    if (!(os.total > 0)) throw new Error('Essa OS está sem valor (serviço sem custo), não dá pra emitir nota fiscal.')
    const { valorIss, liquido } = valoresDaNota(os.total, c.retido, cfg.aliquota_iss)
    const t = form.tomador
    const { data: ini, error: eIni } = await sb.rpc('nfse_iniciar', {
      p_os: osId,
      p: {
        descricao: c.descricao,
        tomador: { tipo: c.tipo, doc: soDigitos(t.doc), nome: c.nome, cep: soDigitos(t.cep), logradouro: t.logradouro.trim(), numero: t.numero.trim(), complemento: t.complemento.trim(), bairro: t.bairro.trim(), cidade: t.cidade.trim(), uf: t.uf.trim().toUpperCase(), ibge: c.tomadorIbge ?? null, email: t.email.trim() },
        local_ibge: c.localIbge,
        local_nome: `${form.local_cidade.trim()}/${form.local_uf.trim().toUpperCase()}`,
        iss_retido: c.retido,
        aliquota: c.retido ? cfg.aliquota_iss : null,
        valor_iss: valorIss,
        valor_liquido: liquido,
      },
    })
    if (eIni) throw new Error(eIni.message)
    const nota = ini as { id: string; serie: string; numero_dps: number }

    // produção restrita já exige a 1.02; produção ainda está na 1.01. Se a Receita recusar o esquema, tenta a próxima
    const ordem: Leiaute[] = ambiente === 'homologacao' ? ['v102', 'v102s', 'novo', 'antigo'] : ['antigo', 'novo', 'v102', 'v102s']
    const valoresIss = (ret: boolean): ValoresIss => {
      const v = valoresDaNota(os.total, ret, cfg.aliquota_iss)
      return { iss_retido: ret, aliquota: ret ? cfg.aliquota_iss : null, valor_iss: v.valorIss, valor_liquido: v.liquido }
    }
    let retido = c.retido
    let inverteu = false
    let ultimo = ''
    for (let i = 0; i < ordem.length;) {
      const leiaute = ordem[i]
      const agora = new Date(Date.now() - 60_000)
      const hoje = dataHoraBrasilia(agora).slice(0, 10)
      const { id: dpsId, xml } = montaDps({
        ambiente, leiaute, serie: nota.serie, numero: nota.numero_dps, emissao: agora, competencia: hoje,
        prestador: { cnpj: cfg.cnpj, ibge: cfg.ibge, fone: cfg.fone, email: cfg.email, opSimpNac: cfg.op_simp_nac, regApTribSN: cfg.reg_ap_trib_sn, regEspTrib: cfg.reg_esp_trib, pTotTribSN: cfg.p_tot_trib_sn },
        tomador: c.tipo === 'nenhum' ? null : { doc: t.doc, nome: c.nome, endereco: c.endereco, email: t.email || null },
        servico: { localIbge: c.localIbge, cTribNac: cfg.ctribnac, cNBS: cfg.cnbs, descricao: c.descricao },
        valor: os.total,
        issRetido: retido,
        aliquota: retido ? cfg.aliquota_iss : null,
      })
      const assinado = assinaDps(xml, dpsId, cert)
      await gravaErro(sb, nota.id, 'processando', 'Enviando para a Receita…', dpsId)

      let r
      try {
        r = await enviaDps(ambiente, assinado, cert)
      } catch (e) {
        if (!(e instanceof SemResposta)) throw e
        const achada = await notaDaDps(ambiente, dpsId, cert).catch(() => null)
        if (achada) {
          await gravaEmitida(sb, nota.id, dpsId, achada, valoresIss(retido))
          atualiza()
          return { id: nota.id, numero: achada.numero, ambiente }
        }
        await gravaErro(sb, nota.id, 'processando', `Sem resposta da Receita (${e.message}). Tente de novo: o sistema confere antes de reenviar.`, dpsId)
        atualiza()
        throw new Error('A Receita não respondeu. Espere um minuto e clique em emitir de novo: o sistema confere se a nota saiu antes de mandar outra.')
      }
      if (r.ok) {
        await gravaEmitida(sb, nota.id, dpsId, r.nfse, valoresIss(retido))
        atualiza()
        return { id: nota.id, numero: r.nfse.numero, ambiente }
      }
      // mostra o erro da variação mais provável, a não ser que seja só a versão do leiaute
      if (!ultimo || ultimo.includes("'versao'")) ultimo = r.mensagem
      // E0657 = a prefeitura tem outra regra de retenção
      if (r.erros.some((x) => x.codigo === 'E0657') && cfg.reter_iss === 'nunca') {
        const msg = 'A prefeitura exige que esse cliente retenha o ISS, e a nota está configurada para nunca reter (orientação do contador). Fale com o contador: se ele liberar, o master muda em Configurações → Nota fiscal → Retenção do ISS.'
        await gravaErro(sb, nota.id, 'erro', msg)
        atualiza()
        throw new Error(msg)
      }
      // seguindo a prefeitura: inverte uma vez
      if (!inverteu && r.erros.some((x) => x.codigo === 'E0657')) {
        retido = !retido
        inverteu = true
        ultimo = ''
        continue
      }
      // E1235 = falha no esquema XML: tenta a próxima variação
      if (!r.erros.some((x) => x.codigo === 'E1235')) break
      i++
    }
    await gravaErro(sb, nota.id, 'erro', ultimo)
    atualiza()
    throw new Error(`A Receita recusou: ${ultimo}`)
  })
}

/* ------------------------------------------------------------------ configuração (só master) */

/** Recebe o .pfx e a senha, confere, cifra e guarda. Nada disso volta para a tela. */
export async function salvarCertificado(fd: FormData): Promise<Resultado<{ titular: string; validade: string }>> {
  return executa(async () => {
    await exigeSessao({ gestor: true })
    const arquivo = fd.get('arquivo')
    const senha = String(fd.get('senha') ?? '')
    if (!(arquivo instanceof File) || arquivo.size === 0) throw new Error('Escolha o arquivo do certificado (.pfx).')
    if (arquivo.size > 100_000) throw new Error('Arquivo grande demais para ser um certificado A1.')
    if (!senha) throw new Error('Digite a senha do certificado.')
    const sb = await createClient()
    const cfg = await carregarConfigNota(sb)
    if (!cfg) throw new Error('Nota fiscal não configurada.')
    const pfx = Buffer.from(await arquivo.arrayBuffer())
    let cert
    try { cert = abreCertificado(pfx, senha) } catch (e) { throw new Error(e instanceof ErroCertificado ? e.message : 'Não consegui abrir o certificado.') }
    if (cert.cnpj && cert.cnpj !== soDigitos(cfg.cnpj)) throw new Error(`Esse certificado é do CNPJ ${cert.cnpj}, não do CNPJ da nota (${cfg.cnpj}).`)
    if (cert.validoAte.getTime() < Date.now()) throw new Error('Esse certificado já venceu.')
    let cifrado
    try { cifrado = cifraCertificado(pfx, senha) } catch (e) { throw new Error(e instanceof Error ? e.message : 'Erro ao cifrar.') }
    const { error } = await sb.rpc('nfse_salvar_certificado', { p_cifrado: cifrado, p_titular: cert.titular, p_cnpj: cert.cnpj, p_validade: cert.validoAte.toISOString() })
    if (error) throw new Error(error.message)
    revalidatePath('/configuracoes')
    revalidatePath('/notas')
    return { titular: cert.titular, validade: cert.validoAte.toISOString() }
  })
}

export interface AjustesNota {
  ambiente: 'homologacao' | 'producao'
  fone: string
  email: string
  aliquota_iss: number
  reter_iss: 'nunca' | 'prefeitura'
}

export async function salvarAjustesNota(a: AjustesNota): Promise<Resultado> {
  return executa(async () => {
    const s = await exigeSessao({ gestor: true })
    if (!['homologacao', 'producao'].includes(a.ambiente)) throw new Error('Ambiente inválido.')
    if (!(a.aliquota_iss >= 0 && a.aliquota_iss <= 5)) throw new Error('Alíquota do ISS entre 0 e 5%.')
    if (!['nunca', 'prefeitura'].includes(a.reter_iss)) throw new Error('Retenção inválida.')
    const sb = await createClient()
    const { error } = await sb.from('nfse_config').update({
      ambiente: a.ambiente, fone: soDigitos(a.fone) || null, email: a.email.trim() || null, aliquota_iss: a.aliquota_iss, reter_iss: a.reter_iss,
    }).eq('empresa_id', s.profile.empresa_id)
    if (error) throw new Error(error.message)
    revalidatePath('/configuracoes')
    revalidatePath('/notas')
    return undefined
  })
}
