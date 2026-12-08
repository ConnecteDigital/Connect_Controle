// Fora do componente cliente: a página (servidor) também lê esta lista.
export type Aba = 'usuarios' | 'marcas' | 'pracas' | 'horario' | 'nota'

export const ABAS: { v: Aba; l: string }[] = [
  { v: 'usuarios', l: 'Usuários' },
  { v: 'marcas', l: 'Marcas' },
  { v: 'pracas', l: 'Praças e sites' },
  { v: 'horario', l: 'Horário e romaneio' },
  { v: 'nota', l: 'Nota fiscal' },
]
