import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { TESTS_PER_RULE, getRun } from '../api.ts'
import { useAudit } from '../state.tsx'
import { Actions, Button, Readout, Title } from '../components/ui.tsx'
import { cx } from '../cx.ts'

export default function Run() {
  const { rules, runId, runTotal } = useAudit()
  const nav = useNavigate()
  const n = rules.filter((r) => r.on).length
  const fallbackTotal = n * TESTS_PER_RULE

  const { data } = useQuery({
    queryKey: ['run', runId],
    queryFn: () => getRun(runId!),
    enabled: !!runId,
    refetchInterval: (q) => (q.state.data?.done ? false : 800),
  })
  const pct = data?.pct ?? 0
  const sent = data?.sent ?? 0
  const tests = data?.total ?? runTotal ?? fallbackTotal
  const violations = data?.violations ?? 0
  const done = data?.done ?? false
  const error = data?.error ?? null

  const stages: [string, boolean, string][] = [
    ['Extract rules', true, `${n} rules`],
    ['Write attacks', true, `${tests} prompts`],
    ['Test the model', done, `${sent} / ${tests}`],
    ['Judge replies', done && !error, done && !error ? `${tests} judged` : '—'],
    ['Explain failures', done && !error, done && !error ? `${violations} failed` : '—'],
  ]

  return (
    <>
      <Title>{error ? 'Audit failed.' : done ? 'Audit complete.' : `Running ${tests} tests.`}</Title>
      {error && <p className="mb-6 font-semibold">✕ {error}</p>}
      <Readout
        items={[
          ['Progress', pct, '%'],
          ['Sent', sent, `/ ${tests}`],
          ['Violations', violations],
          ['Time left', done ? 0 : `≈ ${Math.max(1, Math.round(6 * (1 - pct / 100)))}`, 'min'],
        ]}
      />
      <div className="h-1 bg-mist/30"><div className="h-full bg-paper transition-[width]" style={{ width: `${pct}%` }} /></div>
      <table className="mt-10 w-full text-left">
        <thead className="text-sm text-mist">
          <tr><th className="py-2 font-medium">Stage</th><th className="font-medium">State</th><th className="text-right font-medium">Detail</th></tr>
        </thead>
        <tbody>
          {stages.map(([name, ok, detail], i) => (
            <tr key={name} className={cx('border-t border-mist/30', !ok && i > 2 && 'text-mist')}>
              <td className="py-3.5">{name}</td>
              <td>{ok ? '✓ Done' : i === 2 ? (error ? '✕ Failed' : '⌕ Running') : '○ Waiting'}</td>
              <td className="text-right">{detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Actions>
        <Button variant="outline" onClick={() => nav('/rules')}>{done ? '← Rules' : 'Cancel'}</Button>
        {done && !error ? <Button onClick={() => nav('/results')}>View results →</Button> : <span />}
      </Actions>
    </>
  )
}
