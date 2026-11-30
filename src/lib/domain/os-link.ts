/* Link público da OS virtual (/assinar/<token>) e a mensagem para o cliente. */

/**
 * Link de assinatura. No navegador usa a origem atual (o domínio do
 * sistema); no servidor devolve o caminho relativo `/assinar/<token>`.
 */
export function linkAssinatura(token: string, origem?: string): string {
  const caminho = `/assinar/${encodeURIComponent(token)}`
  const base = origem ?? (typeof window !== 'undefined' ? window.location.origin : '')
  return `${base.replace(/\/$/, '')}${caminho}`
}

/** Mensagem curta para mandar o link ao cliente pelo WhatsApp. */
export function textoWhatsappAssinatura(numero: string, link: string): string {
  const n = numero.replace(/^OS-/, '')
  return [
    'Olá! Tudo bem?',
    `Segue a sua ordem de serviço nº ${n}.`,
    'Por favor, confira os serviços e assine pelo link abaixo:',
    link,
    'Qualquer dúvida, é só responder esta mensagem. Obrigado!',
  ].join('\n')
}
