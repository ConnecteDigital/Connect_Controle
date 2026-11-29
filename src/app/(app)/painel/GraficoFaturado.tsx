'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formataDinheiro } from '@/lib/domain/dinheiro'

export interface PontoFaturado {
  /** yyyy-mm-dd */
  dia: string
  total: number
}

const DIA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const semana = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number)
  return DIA_SEMANA[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]
}

const tick = { fill: 'var(--foreground-soft)', fontSize: 11 }

/** Faturado por dia de execução da OS — uma série, laranja, sem legenda. */
export function GraficoFaturado({ dados }: { dados: PontoFaturado[] }) {
  const curto = dados.length <= 7
  return (
    <div className="h-[190px] w-full" aria-label="Gráfico de faturado por dia" role="img">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={dados} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap={curto ? '28%' : '18%'}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis
            dataKey="dia"
            tickFormatter={(d: string) => (curto ? `${semana(d)} ${d.slice(8, 10)}` : d.slice(8, 10))}
            tick={tick}
            axisLine={false}
            tickLine={false}
            interval="preserveStartEnd"
            minTickGap={6}
          />
          <YAxis
            tickFormatter={(v: number) => (v ? compacto.format(v) : '0')}
            tick={tick}
            axisLine={false}
            tickLine={false}
            width={40}
          />
          <Tooltip
            cursor={{ fill: 'var(--surface-hover)' }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null
              const dia = String(label ?? '')
              return (
                <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[12px] shadow-float">
                  <p className="text-soft">{semana(dia)}, {ddmm(dia)}</p>
                  <p className="num mt-0.5 text-[13px] font-semibold text-fg">{formataDinheiro(Number(payload[0].value ?? 0))}</p>
                </div>
              )
            }}
          />
          <Bar dataKey="total" fill="var(--primary)" radius={[3, 3, 0, 0]} maxBarSize={36} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
