'use client'

import { alternaTecnico } from '@/lib/domain/tecnicos'

/* Técnicos responsáveis: toca no nome para escolher, até 2.
   Com dois, o serviço é dividido (metade do valor pra cada, cada um com a
   própria comissão). O primeiro tocado é o principal. */

export interface EscolhaTecnicosProps {
  tecnicos: { id: string; nome: string }[]
  /** [principal, segundo] — vazio = a definir */
  valor: string[]
  aoMudar: (ids: string[]) => void
  /** mostra o chip "A definir" (chamado ainda sem técnico) */
  aDefinir?: boolean
  tamanho?: 'p' | 'm'
  /** 'surface': chips claros com borda (dentro de caixa colorida) */
  fundo?: 'chip' | 'surface'
  testid?: string
}

export function EscolhaTecnicos({ tecnicos, valor, aoMudar, aDefinir = false, tamanho = 'm', fundo = 'chip', testid = 'tecnicos' }: EscolhaTecnicosProps) {
  const chip = (on: boolean) =>
    `${tamanho === 'p' ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-[12.5px]'} rounded-full transition-colors ${on ? 'bg-ink font-semibold text-on-ink' : fundo === 'surface' ? 'bg-surface text-soft shadow-[0_0_0_1px_var(--border)] hover:text-fg' : 'bg-chip text-soft hover:text-fg'}`
  // técnico já escolhido que não está na lista (inativo): continua aparecendo
  const extras = valor.filter((id) => !tecnicos.some((t) => t.id === id)).map((id) => ({ id, nome: 'Técnico inativo' }))
  return (
    <div data-testid={testid}>
      <div className="flex flex-wrap gap-1.5">
        {aDefinir && <button type="button" onClick={() => aoMudar([])} className={chip(valor.length === 0)}>A definir</button>}
        {[...tecnicos, ...extras].map((t) => (
          <button key={t.id} type="button" onClick={() => aoMudar(alternaTecnico(valor, t.id))} className={chip(valor.includes(t.id))}>{t.nome}</button>
        ))}
        {!tecnicos.length && <span className="text-[12px] text-faint">Nenhum técnico ativo nesta praça.</span>}
      </div>
      {valor.length === 2 && <p className="mt-1.5 text-[11.5px] text-faint">Dois técnicos: metade do valor pra cada, cada um com a própria comissão.</p>}
    </div>
  )
}
