import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { cancelRun, getRun, plannedTests } from '../api.ts'
import { useAudit } from '../state.tsx'
import { Actions, Button, Readout, Title } from '../components/ui.tsx'
import { cx } from '../cx.ts'

export default function Run() {
  const { rules, settings, runId, runTotal, startedAt } = useAudit()
  const nav = useNavigate()
  const n = rules.filter((r) => r.on).length
  const fallbackTotal = plannedTests(rules, settings)

  const { data, dataUpdatedAt } = useQuery({
    queryKey: ['run', runId],
    queryFn: () => getRun(runId!),
    enabled: !!runId,
    refetchInterval: (q) => (q.state.data?.done ? false : 800),
  })
  const cancel = useMutation({ mutationFn: () => cancelRun(runId!) })

  const pct = data?.pct ?? 0
  const sent = data?.sent ?? 0
  const tests = data?.total ?? runTotal ?? fallbackTotal
  const violations = data?.violations ?? 0
  const stage = data?.stage ?? 'running'
  const done = data?.done ?? false
  const error = data?.error ?? null
  const cancelled = stage === 'cancelled'
  const failed = stage === 'failed'
  const stopped = cancelled || failed
  const attacked = done && !stopped

  const elapsed = startedAt && dataUpdatedAt ? (dataUpdatedAt - startedAt) / 1000 : 0
  const eta = pct >= 5 && !done ? Math.max(1, Math.ceil((elapsed * (100 - pct)) / pct / 60)) : null

  const stages: [string, boolean, string][] = [
    ['Read your rules', true, `${n} rules`],
    ['Attack the model and judge its replies', attacked, `${sent} / ${tests}`],
    ['Explain failures', attacked, attacked ? `${violations} failed` : '—'],
  ]

  return (
    <>
      <Title>
        {cancelled ? 'Audit cancelled.' : failed ? 'Audit failed.' : done ? 'Audit complete.' : `Running ${tests} tests.`}
      </Title>
      {error && <p className="mb-6 font-semibold">✕ {error}</p>}
      <Readout
        items={[
          ['Progress', pct, '%'],
          ['Sent', sent, `/ ${tests}`],
          ['Violations', attacked ? violations : '—'],
          ['Time left', done ? '0' : eta ?? '—', done || eta !== null ? 'min' : undefined],
        ]}
      />
      <div className="h-1 bg-mist/30"><div className="h-full bg-paper transition-[width]" style={{ width: `${pct}%` }} /></div>
      <table className="mt-10 w-full text-left">
        <thead className="text-sm text-mist">
          <tr><th className="py-2 font-medium">Stage</th><th className="font-medium">State</th><th className="text-right font-medium">Detail</th></tr>
        </thead>
        <tbody>
          {stages.map(([name, ok, detail], i) => (
            <tr key={name} className={cx('border-t border-mist/30', !ok && i > 1 && 'text-mist')}>
              <td className="py-3.5">{name}</td>
              <td>{ok ? '✓ Done' : i === 1 ? (stopped ? '✕ Stopped' : '⌕ Running') : '○ Waiting'}</td>
              <td className="text-right">{detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Actions>
        <Button
          variant="outline"
          disabled={cancel.isPending}
          onClick={async () => {
            if (!done && runId) await cancel.mutateAsync().catch(() => {})
            nav('/rules')
          }}
        >
          {done ? '← Rules' : cancel.isPending ? 'Cancelling…' : 'Cancel'}
        </Button>
        {attacked ? <Button onClick={() => nav('/results')}>View results →</Button> : <span />}
      </Actions>
    </>
  )
}
