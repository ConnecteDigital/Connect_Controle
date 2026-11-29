'use client'

import { Moon, Sun } from 'lucide-react'

export function AlternarTema({ className = '' }: { className?: string }) {
  function trocar() {
    const atual = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
    const novo = atual === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = novo
    try { localStorage.setItem('cc-tema', novo) } catch {}
  }
  return (
    <button type="button" onClick={trocar} aria-label="Alternar tema claro/escuro" title="Tema claro/escuro" className={className}>
      <Sun size={16} className="hidden dark:block" />
      <Moon size={16} className="dark:hidden" />
    </button>
  )
}
