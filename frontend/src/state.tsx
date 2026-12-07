import { createContext, useContext, useState, type ReactNode } from 'react'
import type { Rule } from './api.ts'

interface Audit {
  model?: string
  file?: string
  rules: Rule[]
  startedAt?: number
  setModel: (m?: string) => void
  setSource: (file: string, rules: Rule[]) => void
  clearSource: () => void
  toggle: (id: string) => void
  start: () => void
}

const Ctx = createContext<Audit | null>(null)

export function AuditProvider({ children }: { children: ReactNode }) {
  const [model, setModel] = useState<string>()
  const [file, setFile] = useState<string>()
  const [rules, setRules] = useState<Rule[]>([])
  const [startedAt, setStartedAt] = useState<number>()

  const value: Audit = {
    model, file, rules, startedAt, setModel,
    setSource: (f, r) => { setFile(f); setRules(r) },
    clearSource: () => { setFile(undefined); setRules([]); setStartedAt(undefined) },
    toggle: (id) => setRules((rs) => rs.map((r) => (r.id === id ? { ...r, on: !r.on } : r))),
    start: () => setStartedAt(Date.now()),
  }
  return <Ctx value={value}>{children}</Ctx>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAudit() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAudit must be used inside AuditProvider')
  return ctx
}
