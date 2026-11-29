'use client'

import { useSyncExternalStore } from 'react'

const nada = () => () => {}

/** true só no navegador (evita diferença servidor × navegador em portais). */
export function useMontado(): boolean {
  return useSyncExternalStore(nada, () => true, () => false)
}
