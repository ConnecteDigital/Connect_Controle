/** CPF / CNPJ: máscara enquanto digita e conferência dos dígitos. */

export function soDigitos(v: string): string {
  return v.replace(/\D/g, '')
}

/** "12345678901" → "123.456.789-01"; "12345678000190" → "12.345.678/0001-90" */
export function mascaraCpfCnpj(v: string): string {
  const d = soDigitos(v).slice(0, 14)
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2')
  }
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2')
}

function cpfValido(d: string): boolean {
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  for (const t of [9, 10]) {
    let s = 0
    for (let i = 0; i < t; i++) s += Number(d[i]) * (t + 1 - i)
    if (((s * 10) % 11) % 10 !== Number(d[t])) return false
  }
  return true
}

function cnpjValido(d: string): boolean {
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false
  for (const t of [12, 13]) {
    let s = 0
    let peso = t - 7
    for (let i = 0; i < t; i++) {
      s += Number(d[i]) * peso
      peso = peso === 2 ? 9 : peso - 1
    }
    const dv = s % 11 < 2 ? 0 : 11 - (s % 11)
    if (dv !== Number(d[t])) return false
  }
  return true
}

/** true para CPF ou CNPJ com dígitos verificadores certos. */
export function documentoValido(v: string): boolean {
  const d = soDigitos(v)
  return d.length === 11 ? cpfValido(d) : cnpjValido(d)
}
