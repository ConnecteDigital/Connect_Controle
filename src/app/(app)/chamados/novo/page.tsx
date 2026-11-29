import { connection } from 'next/server'
import { carregarApp } from '@/lib/app-dados'
import { hojeSP, horaSP } from '@/lib/domain/periodo'
import { HORARIO_PADRAO } from '@/lib/domain/turno'
import { NovoChamadoForm } from './NovoChamadoForm'

export default async function NovoChamadoPage() {
  await connection()
  const { sessao, cad, contexto, praca, marca } = await carregarApp()
  if (!contexto || !praca || !marca) return <p>Escolha a praça e o site no topo.</p>

  return (
    <NovoChamadoForm
      contexto={contexto}
      pracaNome={praca.nome}
      marcaNome={marca.nome}
      uf={praca.uf}
      problemas={cad.problemas.map((p) => p.nome)}
      tecnicos={cad.tecnicos.filter((t) => !t.praca_id || t.praca_id === praca.id).map((t) => ({ id: t.id, nome: t.nome }))}
      motivosCancelamento={cad.motivos.filter((m) => m.status === 'cancelado').map((m) => ({ id: m.id, nome: m.nome }))}
      horario={sessao.empresa.config.horario_comercial ?? HORARIO_PADRAO}
      hoje={hojeSP()}
      agora={horaSP()}
    />
  )
}
