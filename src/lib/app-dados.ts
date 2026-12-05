import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSessao } from '@/lib/sessao'
import { lerContexto, lerTodasMarcas } from '@/lib/contexto'
import { carregarCadastros, cadastrosDoUsuario, contextoValido } from '@/lib/db/cadastros'
import type { Contexto } from '@/lib/types'

/**
 * Tudo que as telas logadas precisam: sessão, client do Supabase, cadastros e
 * o contexto efetivo (praça → site). Sem cookie válido, cai no primeiro site.
 */
export const carregarApp = cache(async () => {
  // sessão e cadastros em paralelo (os cadastros já vêm filtrados pela RLS do usuário)
  const sb = await createClient()
  const [sessao, todos, salvo, todasMarcas] = await Promise.all([getSessao(), carregarCadastros(sb), lerContexto(), lerTodasMarcas()])
  if (!sessao) redirect('/login')
  // atendente fixa só enxerga (e troca entre) as praças dela
  const cad = cadastrosDoUsuario(todos, sessao.profile.pracas_permitidas)

  let contexto: Contexto | null =
    salvo && contextoValido(cad, salvo.praca_id, salvo.marca_id) ? salvo : null
  if (!contexto) {
    // sem escolha salva: a praça fixa da atendente, senão a primeira
    const primeiraPraca = cad.pracas.find((p) => p.id === sessao.profile.praca_padrao_id) ?? cad.pracas[0]
    const site = primeiraPraca
      ? cad.sites
          .filter((s) => s.praca_id === primeiraPraca.id)
          .sort((a, b) => (cad.marcas.find((m) => m.id === a.marca_id)?.ordem ?? 0) - (cad.marcas.find((m) => m.id === b.marca_id)?.ordem ?? 0))[0]
      : null
    contexto = site ? { praca_id: site.praca_id, marca_id: site.marca_id } : null
  }

  const praca = cad.pracas.find((p) => p.id === contexto?.praca_id) ?? null
  const marca = cad.marcas.find((m) => m.id === contexto?.marca_id) ?? null
  return { sessao, sb, cad, contexto, praca, marca, todasMarcas }
})
