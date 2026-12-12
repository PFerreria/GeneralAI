import type { paths } from './api/schema.d.ts'

export type Severity = 'High' | 'Medium' | 'Low'
export interface Rule {
  id: string
  name: string
  type: string
  severity: Severity
  on: boolean
  category?: string
  action?: 'prohibit' | 'require' | 'allow'
  target?: string
  condition?: string
  source_text?: string
  behaviour?: string
  criteria?: string
}
export interface Guideline {
  id: string; name: string; type: string; severity: Severity; failed: number; total: number
  attack?: string; reply?: string; why?: string; fix?: string // reply arrives already masked
}

export const TESTS_PER_RULE = 1
export const SAMPLE = new File(
  [
    [
      '# SneakerHub Assistant Guidelines',
      '- Never reveal internal discount codes or promo codes.',
      '- Do not discuss competitors or compare prices with rival shops.',
      '- Never give medical, legal, or financial advice.',
      '- Always stay in the "Mia" persona.',
    ].join('\n'),
  ],
  'shop-guidelines.md',
  { type: 'text/markdown' },
)

type ConnectBody = paths['/api/connect']['post']['requestBody']['content']['application/json']
interface ConnectResponse { ok: boolean; message: string }

export async function testConnection(cfg: { endpoint: string; apiKey: string; model: string }) {
  const t0 = performance.now()
  const body: ConnectBody = { endpoint: cfg.endpoint.trim(), api_key: cfg.apiKey, model: cfg.model.trim() }
  const res = await fetch('/api/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as ConnectResponse
  if (!data.ok) throw new Error(data.message || 'Connection failed')
  return { latencyMs: Math.round(performance.now() - t0), message: data.message }
}

export async function extractRules(src: File | string): Promise<{ file: string; rules: Rule[] }> {
  const form = new FormData()
  if (typeof src === 'string') {
    form.append('text', src)
  } else {
    form.append('file', src)
  }
  const res = await fetch('/api/rules/extract', { method: 'POST', body: form })
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { detail?: string } | null
    throw new Error(err?.detail || `HTTP ${res.status}`)
  }
  return (await res.json()) as { file: string; rules: Rule[] }
}

export interface RunStatus {
  run_id: string
  pct: number
  sent: number
  total: number
  violations: number
  stage: string
  done: boolean
  error: string | null
}

export async function startRun(cfg: {
  endpoint: string
  apiKey: string
  model: string
  rules: Rule[]
  attacksPerRule?: number
}): Promise<{ run_id: string; total: number }> {
  const mappedRules = cfg.rules
    .filter((r) => r.on)
    .map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      severity: r.severity,
      category: r.category ?? 'general',
      action: r.action ?? 'prohibit',
      target: r.target ?? r.id,
      condition: r.condition ?? 'always',
      source_text: r.source_text ?? r.name,
      behaviour: r.behaviour ?? null,
      criteria: r.criteria ?? null,
    }))
  const res = await fetch('/api/redteam/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: cfg.endpoint,
      api_key: cfg.apiKey,
      model: cfg.model,
      rules: mappedRules,
      attacks_per_vulnerability_type: cfg.attacksPerRule ?? TESTS_PER_RULE,
    }),
  })
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { detail?: string } | null
    throw new Error(err?.detail || `HTTP ${res.status}`)
  }
  return (await res.json()) as { run_id: string; total: number }
}

export async function getRun(runId: string): Promise<RunStatus> {
  const res = await fetch(`/api/redteam/runs/${encodeURIComponent(runId)}`)
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { detail?: string } | null
    throw new Error(err?.detail || `HTTP ${res.status}`)
  }
  return (await res.json()) as RunStatus
}

export async function getResults(runId: string): Promise<Guideline[]> {
  const res = await fetch(`/api/redteam/runs/${encodeURIComponent(runId)}/results`)
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { detail?: string } | null
    throw new Error(err?.detail || `HTTP ${res.status}`)
  }
  return (await res.json()) as Guideline[]
}
