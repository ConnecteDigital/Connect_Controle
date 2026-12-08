import {
  DIA_LONGO, dataPorExtenso, diaDaSemana, faixasTecnicos, horaCurta, marcaDaVisita, paraBloco, somaDias, type TecnicoSimples, type VisitaAgenda,
} from '@/lib/db/agenda'
import type { BrutosInicio } from '@/lib/db/inicio'
import type { BlocoVisita, FaixaTecnico, MarcaTag } from '@/components/TecnicosHoje'
import type { StatusChamado } from '@/lib/types'

/* =====================================================================
   Montagem da tela Início (pura: entra o que veio do banco, sai o que a
   tela mostra). Usada pela página e pela prévia com dados fictícios.
   ===================================================================== */

export type Escopo = 'marca' | 'praca' | 'rede'

export interface ProximoAgendamento {
  id: string
  quando: 'hoje' | 'amanha'
  hora: string | null
  cliente: string
  detalhe: string
  status: StatusChamado
  tecnico: string | null
  atrasado: boolean
  marca: MarcaTag | null
}

export interface DadosInicio {
  saudacao: string
  resumo: string
  linhaContexto: string[]
  escopo: Escopo
  /** null = sem seletor (atendente) */
  rotuloMarca: string | null
  kpis: {
    contatos: number
    contatosDelta: number
    diaSemanaPassada: string
    agendados: number
    semTecnico: number
    emCampo: number
    emCampoDetalhe: string
    executados: number
    conversao: number | null
    faturado: number
    ticket: number | null
  }
  linha: string
  faixas: FaixaTecnico[]
  blocos: BlocoVisita[]
  visitasHoje: number
  agora: string
  proximos: ProximoAgendamento[]
}

export interface EntradaInicio {
  brutos: BrutosInicio
  hoje: string
  /** "HH:MM" de São Paulo */
  agora: string
  nomeUsuario: string
  escopo: Escopo
  mostrarSeletor: boolean
  praca: { id: string; nome: string } | null
  marca: { id: string; nome_curto: string } | null
  marcas: { id: string; nome_curto: string; cor: string | null }[]
  pracas: { id: string; nome: string }[]
  tecnicos: TecnicoSimples[]
}

function saudacaoDa(hora: string) {
  const h = Number(hora.slice(0, 2))
  if (h >= 5 && h < 12) return 'Bom dia'
  if (h >= 12 && h < 18) return 'Boa tarde'
  return 'Boa noite'
}

/** "no Rio de Janeiro", "em Petrópolis" */
export function naPraca(nome: string) {
  return /^(Rio|Interior)\b/.test(nome) ? `no ${nome}` : `em ${nome}`
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
const OCUPA: StatusChamado[] = ['agendado', 'no_local', 'executado', 'orcamento']

export function montarInicio(e: EntradaInicio): DadosInicio {
  const { brutos, hoje, agora, escopo } = e
  const amanha = somaDias(hoje, 1)
  const misturaMarcas = escopo !== 'marca'
  const tag = marcaDaVisita(e.marcas, e.marca?.id, misturaMarcas)
  const nomeTec = new Map(e.tecnicos.map((t) => [t.id, t.nome]))
  const nomePraca = new Map(e.pracas.map((p) => [p.id, p.nome]))

  const doDia = brutos.visitas.filter((v) => v.agendado_data === hoje)
  const ativasHoje = doDia.filter((v) => OCUPA.includes(v.status))
  const agendadosHoje = doDia.filter((v) => v.status === 'agendado')
  const noLocal = doDia.filter((v) => v.status === 'no_local')
  const tecnicosEmCampo = new Set(noLocal.map((v) => v.tecnico_id).filter(Boolean))

  // nomes
  const primeiroNome = e.nomeUsuario.trim().split(/\s+/)[0] || ''
  const marcaTxt = escopo === 'marca' ? e.marca?.nome_curto ?? '' : e.marcas.map((m) => m.nome_curto).join(' e ')
  const linha = escopo === 'rede' ? 'Rede toda' : [e.praca?.nome, marcaTxt].filter(Boolean).join(' · ')
  const onde = escopo === 'rede' ? 'na rede toda' : `${naPraca(e.praca?.nome ?? '')} · ${marcaTxt}`
  const resumo = ativasHoje.length ? `${plural(ativasHoje.length, 'visita', 'visitas')} hoje ${onde}.` : `Nenhuma visita hoje ${onde}.`

  // KPIs
  const faturado = brutos.osHoje.reduce((a, t) => a + t, 0)
  const executados = brutos.osHoje.length
  const emCampoDetalhe = noLocal.length === 0
    ? 'ninguém no local agora'
    : noLocal.length === 1
      ? [nomeTec.get(noLocal[0].tecnico_id ?? '') ?? 'Sem técnico', noLocal[0].bairro || noLocal[0].cidade].filter(Boolean).join(' · ')
      : `${[...new Set(noLocal.map((v) => nomeTec.get(v.tecnico_id ?? '') ?? 'Sem técnico'))].slice(0, 2).join(', ')}${noLocal.length > 2 ? ` e mais ${noLocal.length - 2}` : ''}`

  // próximos: agendados de hoje (inclusive os atrasados) e de amanhã
  const proximos: ProximoAgendamento[] = brutos.visitas
    .filter((v) => v.status === 'agendado' && (v.agendado_data === hoje || v.agendado_data === amanha))
    .sort((a, b) => a.agendado_data.localeCompare(b.agendado_data) || (a.agendado_hora ?? '99').localeCompare(b.agendado_hora ?? '99'))
    .slice(0, 7)
    .map((v: VisitaAgenda) => {
      const hora = horaCurta(v.agendado_hora)
      return {
        id: v.id,
        quando: v.agendado_data === hoje ? 'hoje' : 'amanha',
        hora,
        cliente: v.nome_contato || 'Sem nome',
        detalhe: [v.problema, v.bairro || v.cidade].filter(Boolean).join(' · '),
        status: v.status,
        tecnico: v.tecnico_id ? [v.tecnico_id, v.tecnico2_id].filter(Boolean).map((id) => nomeTec.get(id!) ?? 'Técnico').join(' e ') : null,
        atrasado: v.agendado_data === hoje && !!hora && hora < agora,
        marca: tag(v.marca_id),
      }
    })

  const pracaFaixa = escopo === 'rede' ? null : e.praca?.id ?? null
  return {
    saudacao: `${saudacaoDa(agora)}${primeiroNome ? `, ${primeiroNome}` : ''}.`,
    resumo,
    linhaContexto: [
      dataPorExtenso(hoje),
      brutos.esperandoAgenda ? `${plural(brutos.esperandoAgenda, 'chamado esperando', 'chamados esperando')} agenda` : 'nenhum chamado esperando agenda',
      tecnicosEmCampo.size ? `${plural(tecnicosEmCampo.size, 'técnico', 'técnicos')} em campo agora` : 'nenhum técnico em campo agora',
    ],
    escopo,
    rotuloMarca: e.mostrarSeletor ? e.marca?.nome_curto ?? 'Esta marca' : null,
    kpis: {
      contatos: brutos.contatosHoje,
      contatosDelta: brutos.contatosHoje - brutos.contatosSemanaPassada,
      diaSemanaPassada: `${DIA_LONGO[diaDaSemana(hoje)].toLowerCase()} passad${diaDaSemana(hoje) >= 6 ? 'o' : 'a'}`,
      agendados: agendadosHoje.length,
      semTecnico: agendadosHoje.filter((v) => !v.tecnico_id).length,
      emCampo: noLocal.length,
      emCampoDetalhe,
      executados,
      conversao: brutos.contatosHoje ? Math.round((100 * executados) / brutos.contatosHoje) : null,
      faturado,
      ticket: executados ? faturado / executados : null,
    },
    linha,
    faixas: faixasTecnicos(e.tecnicos, doDia, pracaFaixa, (id) => (id ? nomePraca.get(id) ?? null : null)),
    blocos: doDia.map((v) => paraBloco(v, tag(v.marca_id))),
    visitasHoje: ativasHoje.length,
    agora,
    proximos,
  }
}
