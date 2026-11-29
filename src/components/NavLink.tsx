'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const ativo = usePathname().startsWith(href)
  return (
    <Link
      href={href}
      className={`rounded-md px-3 py-1.5 ${ativo ? 'bg-[var(--sidebar-active)] text-white font-semibold' : 'text-[var(--sidebar-foreground-soft)] hover:text-white'}`}
    >
      {children}
    </Link>
  )
}
