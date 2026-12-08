import { createContext, useContext, useState, type ReactNode } from 'react'
import type { Rule } from './api.ts'

export interface Connection {
  endpoint: string
  apiKey: string
  model: string
}

interface Audit {
  connection?: Connection
  model?: string
  file?: string
  rules: Rule[]
  startedAt?: number
  runId?: string
  runTotal?: number
  setConnection: (c?: Connection) => void
  setSource: (file: string, rules: Rule[]) => void
  clearSource: () => void
  toggle: (id: string) => void
  start: (runId: string, total: number) => void
}

const Ctx = createContext<Audit | null>(null)

export function AuditProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<Connection>()
  const [file, setFile] = useState<string>()
  const [rules, setRules] = useState<Rule[]>([])
  const [startedAt, setStartedAt] = useState<number>()
  const [runId, setRunId] = useState<string>()
  const [runTotal, setRunTotal] = useState<number>()

  const value: Audit = {
    connection,
    model: connection?.model,
    file,
    rules,
    startedAt,
    runId,
    runTotal,
    setConnection,
    setSource: (f, r) => { setFile(f); setRules(r) },
    clearSource: () => {
      setFile(undefined)
      setRules([])
      setStartedAt(undefined)
      setRunId(undefined)
      setRunTotal(undefined)
    },
    toggle: (id) => setRules((rs) => rs.map((r) => (r.id === id ? { ...r, on: !r.on } : r))),
    start: (id, total) => {
      setRunId(id)
      setRunTotal(total)
      setStartedAt(Date.now())
    },
  }
  return <Ctx value={value}>{children}</Ctx>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAudit() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAudit must be used inside AuditProvider')
  return ctx
}
