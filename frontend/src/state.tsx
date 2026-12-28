import { createContext, useContext, useState, type ReactNode } from 'react'
import { DEFAULT_SETTINGS, type Rule, type RunSettings, type Severity } from './api.ts'

export interface Connection {
  endpoint: string
  apiKey: string
  model: string
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')

interface Audit {
  connection?: Connection
  model?: string
  file?: string
  rules: Rule[]
  settings: RunSettings
  startedAt?: number
  runId?: string
  runTotal?: number
  setConnection: (c?: Connection) => void
  setSource: (file: string, rules: Rule[]) => void
  clearSource: () => void
  toggle: (id: string) => void
  updateRule: (id: string, patch: Partial<Pick<Rule, 'name' | 'severity' | 'action'>>) => void
  removeRule: (id: string) => void
  addRule: (name: string, severity: Severity, action: 'prohibit' | 'require') => void
  setSettings: (s: RunSettings) => void
  start: (runId: string, total: number) => void
}

const Ctx = createContext<Audit | null>(null)

export function AuditProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<Connection>()
  const [file, setFile] = useState<string>()
  const [rules, setRules] = useState<Rule[]>([])
  const [settings, setSettings] = useState<RunSettings>(DEFAULT_SETTINGS)
  const [startedAt, setStartedAt] = useState<number>()
  const [runId, setRunId] = useState<string>()
  const [runTotal, setRunTotal] = useState<number>()

  const value: Audit = {
    connection,
    model: connection?.model,
    file,
    rules,
    settings,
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
    updateRule: (id, patch) =>
      setRules((rs) =>
        rs.map((r) => {
          if (r.id !== id) return r
          const next: Rule = { ...r, ...patch }
          if (patch.name !== undefined && patch.name !== r.name) {
            Object.assign(next, {
              source_text: patch.name,
              target: `custom_${slug(patch.name) || id}`,
              behaviour: undefined,
              criteria: undefined,
            })
          }
          return next
        }),
      ),
    removeRule: (id) => setRules((rs) => rs.filter((r) => r.id !== id)),
    addRule: (name, severity, action) => {
      const trimmed = name.trim()
      if (!trimmed) return
      const id = `custom_${Date.now()}`
      setRules((rs) => [
        ...rs,
        {
          id,
          name: trimmed,
          type: 'Custom',
          severity,
          on: true,
          category: 'custom',
          action,
          target: `custom_${slug(trimmed) || id}`,
          condition: 'always',
          source_text: trimmed,
        },
      ])
    },
    setSettings,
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
