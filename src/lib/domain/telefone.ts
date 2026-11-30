/** Só dígitos, sem DDI 55 — igual a public.normaliza_telefone no banco. */
export function normalizaTelefone(valor: string | null | undefined): string | null {
  const d = (valor ?? '').replace(/\D/g, '')
  if (!d) return null
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d.slice(2)
  return d
}

/** "21971711247" → "(21) 97171-1247" ; fixo "2133334444" → "(21) 3333-4444" */
export function formataTelefone(valor: string | null | undefined): string {
  const d = normalizaTelefone(valor)
  if (!d) return ''
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  if (d.length === 9) return `${d.slice(0, 5)}-${d.slice(5)}`
  if (d.length === 8) return `${d.slice(0, 4)}-${d.slice(4)}`
  return d
}

/** Máscara enquanto digita (aceita colar com +55, espaços etc.). */
export function mascaraTelefone(valor: string): string {
  const d = (normalizaTelefone(valor) ?? '').slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

/** Telefone completo o bastante para procurar duplicado (DDD + número). */
export function telefoneBuscavel(valor: string | null | undefined): boolean {
  const d = normalizaTelefone(valor)
  return !!d && d.length >= 10
}

/**
 * Link para abrir conversa com o cliente no WhatsApp (api.whatsapp.com
 * direto — o redirecionamento do wa.me estraga emojis e acentos do texto).
 */
export function linkWhatsappCliente(telefone: string, texto?: string): string | null {
  const d = normalizaTelefone(telefone)
  if (!d || d.length < 10) return null
  const q = texto ? `&text=${encodeURIComponent(texto)}` : ''
  return `https://api.whatsapp.com/send?phone=55${d}${q}`
}

/**
 * Link para compartilhar um texto no WhatsApp escolhendo a conversa/grupo.
 * (O WhatsApp não permite abrir um grupo específico já com texto.)
 * Usa api.whatsapp.com direto: o redirecionamento do wa.me estraga os
 * emojis do romaneio (🗃️ 👤 🧰 📍 viram "�").
 */
export function linkWhatsappCompartilhar(texto: string): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(texto)}`
}
