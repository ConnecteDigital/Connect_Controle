'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { PontoFaturado } from '@/lib/db/painel'
import { ddmm, diaSemana, reais, reaisCurto } from './formato'

const tick = { fill: 'var(--foreground-faint)', fontSize: 11 }

/** Faturado por dia de execução da OS — barras finas laranja, sem legenda. */
export function GraficoFaturado({ dados, className = 'h-[240px]' }: { dados: PontoFaturado[]; className?: string }) {
  const curto = dados.length <= 8
  return (
    <div className={`w-full ${className}`} aria-label="Gráfico de faturado por dia" role="img">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} margin={{ top: 10, right: 4, bottom: 0, left: 0 }} barCategoryGap="34%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="dia"
            tickFormatter={(d: string) => (curto ? `${diaSemana(d)} ${d.slice(8, 10)}` : d.slice(8, 10))}
            tick={tick}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
            minTickGap={14}
            tickMargin={8}
          />
          <YAxis
            tickFormatter={(v: number) => (v ? reaisCurto(v).replace('R$ ', '') : '0')}
            tick={tick}
            axisLine={false}
            tickLine={false}
            width={52}
          />
          <Tooltip
            cursor={{ fill: 'var(--surface-hover)', radius: 8 } as object}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null
              const dia = String(label ?? '')
              return (
                <div className="rounded-2xl bg-surface px-3.5 py-2.5 text-[12px] shadow-float">
                  <p className="text-soft">{diaSemana(dia)}, {ddmm(dia)}</p>
                  <p className="num mt-0.5 font-display text-[15px] font-semibold text-fg">{reais(Number(payload[0].value ?? 0))}</p>
                </div>
              )
            }}
          />
          <Bar dataKey="total" fill="var(--primary)" radius={[4, 4, 1, 1]} maxBarSize={11} minPointSize={2}
            activeBar={{ fill: 'var(--primary-dark)' }} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
