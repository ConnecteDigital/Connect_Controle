const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 1234.5 → "R$ 1.234,50" (espaço normal, para caber em texto de WhatsApp) */
export function formataDinheiro(valor: number | null | undefined): string {
  return BRL.format(valor ?? 0).replace(/ /g, ' ')
}

/**
 * Aceita o que a atendente digitar: "1.234,50", "1234,5", "1234.50", "R$ 300".
 * Devolve null se não der para entender.
 */
export function parseDinheiro(texto: string | null | undefined): number | null {
  if (texto === null || texto === undefined) return null
  let s = String(texto).replace(/[^\d,.-]/g, '')
  if (!s) return null
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.')
  } else if ((s.match(/\./g) ?? []).length > 1 || /\.\d{3}$/.test(s)) {
    // "1.234" ou "1.234.567" = milhar
    s = s.replace(/\./g, '')
  }
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}
