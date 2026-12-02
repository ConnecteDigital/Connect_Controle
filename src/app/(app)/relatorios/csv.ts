import type { DadosRelatorio } from '@/lib/db/relatorios'
import { STATUS_PERDA } from './rotulos'

/* CSV para o Excel brasileiro: separador ";", vírgula decimal, UTF-8 com BOM. */

const campo = (v: string | number | null | undefined) => {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false }) : v
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const pctNum = (a: number, b: number) => (b > 0 ? Math.round((1000 * a) / b) / 10 : 0)

export function montaCsv(d: DadosRelatorio, cab: { periodo: string; praca: string; marca: string }, nomeBase: (id: string) => string = (id) => id): string {
  const L: (string | number | null)[][] = []
  L.push(['Relatório', 'Connect Controle'], ['Período', cab.periodo], ['Praça', cab.praca], ['Marca', cab.marca], [])

  L.push(['RESUMO', 'Valor'])
  L.push(['Contatos', d.totais.contatos], ['Executados', d.totais.executados], ['Conversão (%)', pctNum(d.totais.executados, d.totais.contatos)],
    ['Faturado (R$)', d.totais.faturado], ['Terceirizado - nossa parte (R$)', d.totais.receita_terceirizado], [])

  const f = d.funil
  L.push(['FUNIL', 'Quantidade', '% dos contatos', '% da etapa anterior'])
  const etapas: [string, number, number][] = [['Contatos', f.contatos, f.contatos], ['Agendados', f.agendados, f.contatos], ['No local', f.no_local, f.agendados], ['Executados', f.executados, f.no_local]]
  for (const [nome, v, ant] of etapas) L.push([nome, v, pctNum(v, f.contatos), nome === 'Contatos' ? null : pctNum(v, ant)])
  L.push([])

  if (d.porBase.length > 1) {
    L.push(['POR BASE', 'Contatos', 'Agendados', 'No local', 'Executados', 'Conversão (%)', 'Faturado (R$)'])
    for (const b of d.porBase) L.push([nomeBase(b.praca_id), b.contatos, b.agendados, b.no_local, b.executados, pctNum(b.executados, b.contatos), b.faturado])
    L.push([])
  }

  L.push(['MOTIVOS DE PERDA', 'Situação', 'Quantidade'])
  for (const p of d.perdas) for (const m of p.motivos) L.push([m.nome, STATUS_PERDA[p.status].titulo, m.qtd])
  L.push([])

  const grupo = (titulo: string, linhas: DadosRelatorio['turnos']) => {
    L.push([titulo, 'Contatos', 'Executados', 'Conversão (%)', 'Faturado (R$)'])
    for (const g of linhas) L.push([g.nome, g.contatos, g.executados, pctNum(g.executados, g.contatos), g.faturado])
    L.push([])
  }
  grupo('POR TURNO', d.turnos)
  grupo('POR CANAL', d.canais)
  grupo('POR PROBLEMA', d.problemas)

  L.push(['TERCEIRIZADOS', 'Serviços', 'Valor dos serviços (R$)', 'Nossa parte (R$)'])
  for (const t of d.terceirizados) L.push([t.parceiro, t.qtd, t.valor, t.receita])

  return '﻿' + L.map((l) => l.map(campo).join(';')).join('\r\n') + '\r\n'
}

export function baixarCsv(conteudo: string, nome: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
