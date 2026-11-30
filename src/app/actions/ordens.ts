'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { exigeSessao, NaoAutorizado } from '@/lib/sessao'
import { podeFinanceiro, podeOperar } from '@/lib/permissoes'
import * as db from '@/lib/db/ordens'
import type { OrdemServico } from '@/lib/types'
import { executa, type Resultado } from './resultado'

/** Acrescenta um pagamento à OS (atendente, master ou financeiro). */
export async function registrarPagamentoOs(osId: string, p: db.NovoPagamento): Promise<Resultado<OrdemServico>> {
  return executa(async () => {
    const s = await exigeSessao()
    const papel = s.profile.papel
    if (!podeOperar(papel) && !podeFinanceiro(papel)) throw new NaoAutorizado('Seu acesso não permite registrar pagamento.')
    const os = await db.registrarPagamento(await createClient(), osId, p)
    revalidatePath('/os')
    revalidatePath('/financeiro')
    revalidatePath(`/chamados/${os.chamado_id}`)
    return os
  })
}
