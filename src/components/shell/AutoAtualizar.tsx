'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

/**
 * Mantém a tela em dia sem F5:
 * - alguém lançou/mexeu num chamado ou OS → atualiza em ~2s (Supabase Realtime);
 * - voltou para a aba depois de um tempo → atualiza;
 * - de garantia, a cada 2 min com a aba aberta.
 * O router.refresh() só busca os dados de novo: o que está digitado na tela continua.
 */
export function AutoAtualizar() {
  const router = useRouter()
  const ultima = useRef(0)
  const pendente = useRef(false)

  useEffect(() => {
    ultima.current = Date.now()
    let timer: ReturnType<typeof setTimeout> | null = null
    const atualizar = () => {
      if (document.visibilityState !== 'visible') { pendente.current = true; return }
      pendente.current = false
      ultima.current = Date.now()
      router.refresh()
    }
    // várias mudanças seguidas (salvar OS mexe em 2 tabelas) viram uma atualização só
    const agendar = () => {
      if (timer) clearTimeout(timer)
      // no máximo uma a cada 5s, mesmo com a equipe toda lançando ao mesmo tempo
      timer = setTimeout(atualizar, Math.max(1500, 5000 - (Date.now() - ultima.current)))
    }

    const sb = createClient()
    const canal = sb
      .channel('mudancas-chamados')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chamados' }, agendar)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ordens_servico' }, agendar)
      .subscribe()

    const aoVoltar = () => {
      if (document.visibilityState !== 'visible') return
      if (pendente.current || Date.now() - ultima.current > 30_000) atualizar()
    }
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoVoltar)
    const garantia = setInterval(() => { if (Date.now() - ultima.current > 120_000) atualizar() }, 30_000)

    return () => {
      if (timer) clearTimeout(timer)
      clearInterval(garantia)
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', aoVoltar)
      void sb.removeChannel(canal)
    }
  }, [router])

  return null
}
