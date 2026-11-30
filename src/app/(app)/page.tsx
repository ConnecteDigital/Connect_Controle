import { redirect } from 'next/navigation'
import { carregarApp } from '@/lib/app-dados'
import { telaInicial } from '@/lib/permissoes'

/** "/" leva cada papel para a sua primeira tela. */
export default async function Raiz() {
  const { sessao } = await carregarApp()
  redirect(telaInicial(sessao.profile.papel))
}
