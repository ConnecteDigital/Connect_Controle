'use client'

import { useEffect } from 'react'

// Erro antes da tela montar (ex.: cabeçalho do app). Recarrega sozinho uma vez;
// se voltar a falhar em seguida, mostra o aviso com o botão.
const CHAVE = 'cc-erro-recarregou'

export default function ErroGeral({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error)
    try {
      const ultima = Number(sessionStorage.getItem(CHAVE) ?? 0)
      if (Date.now() - ultima > 20_000) {
        sessionStorage.setItem(CHAVE, String(Date.now()))
        setTimeout(() => window.location.reload(), 800)
      }
    } catch { /* sem sessionStorage: fica o botão */ }
  }, [error])

  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#0d0c0f', color: '#f4f4f5', fontFamily: 'system-ui, sans-serif' }}>
        <main style={{ maxWidth: 380, padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>Não deu para carregar</h1>
          <p style={{ fontSize: 14, opacity: 0.7, margin: '0 0 18px' }}>Geralmente é a internet oscilando ou o servidor demorando. Os dados estão salvos.</p>
          <button type="button" onClick={() => window.location.reload()}
            style={{ height: 40, padding: '0 20px', borderRadius: 999, border: 0, background: '#f97316', color: '#fff', fontWeight: 600, fontSize: 14 }}>
            Recarregar
          </button>
          {error.digest && <p style={{ fontSize: 11, opacity: 0.4, marginTop: 14 }}>código {error.digest}</p>}
        </main>
      </body>
    </html>
  )
}
