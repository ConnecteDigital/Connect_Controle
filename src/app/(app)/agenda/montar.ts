import {
  dataPorExtenso, faixasTecnicos, horaCurta, inicioDaSemana, marcaDaVisita, paraBloco, somaDias, type TecnicoSimples, type VisitaAgenda,
} from '@/lib/db/agenda'
import type { BlocoVisita, FaixaTecnico, MarcaTag } from '@/components/TecnicosHoje'
import type { StatusChamado } from '@/lib/types'

/* =====================================================================
   Montagem da Agenda (pura). Usada pela página e pela prévia.
   ===================================================================== */

export type Visao = 'dia' | 'semana'
export type EscopoAgenda = 'marca' | 'praca'

export interface ItemAgenda {
  id: string
  data: string
  hora: string | null
  cliente: string
  problema: string | null
  endereco: string
  bairro: string | null
  tecnico: string | null
  status: StatusChamado
  marca: MarcaTag | null
}

export interface DadosAgenda {
  visao: Visao
  data: string
  hoje: string
  /** "HH:MM" só quando o dia mostrado é hoje */
  agora: string | null
  titulo: string
  resumo: string
  /** null = sem seletor de marca (atendente) */
  escopo: EscopoAgenda | null
  rotuloMarca: string
  faixas: FaixaTecnico[]
  blocos: BlocoVisita[]
  itens: ItemAgenda[]
  /** semana: seg..dom */
  dias: string[]
}

export interface EntradaAgenda {
  visitas: VisitaAgenda[]
  visao: Visao
  data: string
  hoje: string
  agora: string
  escopo: EscopoAgenda
  mostrarSeletor: boolean
  praca: { id: string; nome: string } | null
  marca: { id: string; nome_curto: string } | null
  marcas: { id: string; nome_curto: string; cor: string | null }[]
  tecnicos: TecnicoSimples[]
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const diaMes = (d: string) => `${Number(d.slice(8, 10))} de ${MESES[Number(d.slice(5, 7)) - 1]}`

/** "30 de novembro a 6 de dezembro" / "1 a 7 de dezembro" */
export function intervaloPorExtenso(de: string, ate: string) {
  return de.slice(0, 7) === ate.slice(0, 7) ? `${Number(de.slice(8, 10))} a ${diaMes(ate)}` : `${diaMes(de)} a ${diaMes(ate)}`
}

/** Período que a tela precisa buscar. */
export function intervaloDaVisao(visao: Visao, data: string): { de: string; ate: string } {
  if (visao === 'dia') return { de: data, ate: data }
  const de = inicioDaSemana(data)
  return { de, ate: somaDias(de, 6) }
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export function montarAgenda(e: EntradaAgenda): DadosAgenda {
  const { visao, data, hoje } = e
  const { de, ate } = intervaloDaVisao(visao, data)
  const mistura = e.escopo === 'praca'
  const tag = marcaDaVisita(e.marcas, e.marca?.id, mistura)
  const nomeTec = new Map(e.tecnicos.map((t) => [t.id, t.nome]))
  const visitas = e.visitas.filter((v) => v.agendado_data >= de && v.agendado_data <= ate)
  const validas = visitas.filter((v) => v.status !== 'cancelado')
  const semTec = validas.filter((v) => v.status === 'agendado' && !v.tecnico_id).length
  const noLocal = validas.filter((v) => v.status === 'no_local').length

  const marcaTxt = e.escopo === 'marca' ? e.marca?.nome_curto ?? '' : e.marcas.map((m) => m.nome_curto).join(' e ')
  const resumo = [
    [e.praca?.nome, marcaTxt].filter(Boolean).join(' · '),
    validas.length ? plural(validas.length, 'visita', 'visitas') : 'nenhuma visita',
    semTec ? `${semTec} sem técnico` : null,
    noLocal ? `${noLocal} no local` : null,
  ].filter(Boolean).join(' · ')

  const itens: ItemAgenda[] = visitas.map((v) => ({
    id: v.id,
    data: v.agendado_data,
    hora: horaCurta(v.agendado_hora),
    cliente: v.nome_contato || 'Sem nome',
    problema: v.problema,
    endereco: [[v.logradouro, v.numero_endereco].filter(Boolean).join(', '), v.bairro || v.cidade].filter(Boolean).join(' · '),
    bairro: v.bairro || v.cidade,
    tecnico: v.tecnico_id ? [v.tecnico_id, v.tecnico2_id].filter(Boolean).map((id) => nomeTec.get(id!) ?? 'Técnico inativo').join(' e ') : null,
    status: v.status,
    marca: tag(v.marca_id),
  }))

  return {
    visao,
    data,
    hoje,
    agora: visao === 'dia' && data === hoje ? e.agora : null,
    titulo: visao === 'dia' ? `${dataPorExtenso(data)}.` : `${intervaloPorExtenso(de, ate)}.`,
    resumo,
    escopo: e.mostrarSeletor ? e.escopo : null,
    rotuloMarca: e.marca?.nome_curto ?? 'Esta marca',
    faixas: visao === 'dia' ? faixasTecnicos(e.tecnicos, visitas, e.praca?.id ?? null) : [],
    blocos: visao === 'dia' ? visitas.map((v) => paraBloco(v, tag(v.marca_id))) : [],
    itens,
    dias: visao === 'semana' ? Array.from({ length: 7 }, (_, i) => somaDias(de, i)) : [data],
  }
}
