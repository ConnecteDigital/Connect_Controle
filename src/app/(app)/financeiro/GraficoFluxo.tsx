'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formataDinheiro } from '@/lib/domain/dinheiro'
import type { SemanaFluxo } from '@/lib/db/financeiro'
import { ddmm } from './comum'

const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const tick = { fill: 'var(--foreground-faint)', fontSize: 11 }

/** Entradas × saídas pagas por semana do período (laranja × tinta). */
export function GraficoFluxo({ dados }: { dados: SemanaFluxo[] }) {
  return (
    <div className="h-[210px] w-full lg:h-auto lg:min-h-[210px] lg:flex-1" role="img" aria-label="Gráfico de entradas e saídas por semana">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} margin={{ top: 6, right: 0, bottom: 0, left: 0 }} barGap={4} barCategoryGap="26%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="inicio" tick={tick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8}
            tickFormatter={(d: string, i: number) => {
              const s = dados[i]
              return dados.length <= 6 && s ? `${d.slice(8, 10)}–${ddmm(s.fim)}` : ddmm(d)
            }} />
          <YAxis tickFormatter={(v: number) => (v ? compacto.format(v) : '0')} tick={tick} axisLine={false} tickLine={false} width={38} tickCount={4} />
          <Tooltip
            cursor={{ fill: 'var(--surface-hover)', radius: 10 } as object}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const s = payload[0].payload as SemanaFluxo
              return (
                <div className="rounded-2xl bg-surface px-3.5 py-2.5 text-[12px] shadow-float">
                  <p className="text-faint">{ddmm(s.inicio)}{s.fim !== s.inicio ? ` a ${ddmm(s.fim)}` : ''}</p>
                  <p className="num mt-1 flex items-center gap-2"><span className="size-2 rounded-full bg-primary" />Entradas <b className="ml-auto pl-3 font-semibold">{formataDinheiro(s.entradas)}</b></p>
                  <p className="num flex items-center gap-2"><span className="size-2 rounded-full bg-fg" />Saídas <b className="ml-auto pl-3 font-semibold">{formataDinheiro(s.saidas)}</b></p>
                  <p className="num mt-1 border-t border-line pt-1 text-soft">Saldo <b className={`ml-1 font-semibold ${s.entradas - s.saidas >= 0 ? 'text-positive' : 'text-negative'}`}>{formataDinheiro(s.entradas - s.saidas)}</b></p>
                </div>
              )
            }}
          />
          <Bar dataKey="entradas" fill="var(--primary)" radius={[6, 6, 2, 2]} maxBarSize={30} isAnimationActive={false} />
          <Bar dataKey="saidas" fill="var(--foreground)" fillOpacity={0.82} radius={[6, 6, 2, 2]} maxBarSize={30} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
