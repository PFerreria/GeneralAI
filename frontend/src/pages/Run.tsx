import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { TESTS_PER_RULE, getRun } from '../api.ts'
import { useAudit } from '../state.tsx'
import { Actions, Button, Readout, Title } from '../components/ui.tsx'
import { cx } from '../cx.ts'

export default function Run() {
  const { rules, startedAt } = useAudit()
  const nav = useNavigate()
  const n = rules.filter((r) => r.on).length
  const tests = n * TESTS_PER_RULE

  const { data } = useQuery({
    queryKey: ['run', startedAt],
    queryFn: () => getRun(startedAt!, tests),
    refetchInterval: (q) => (q.state.data?.done ? false : 400),
  })
  const { pct, sent, violations, done } = data ?? { pct: 0, sent: 0, violations: 0, done: false }

  const stages: [string, boolean, string][] = [
    ['Extract rules', true, `${n} rules`],
    ['Write attacks', true, `${tests} prompts`],
    ['Test the model', done, `${sent} / ${tests}`],
    ['Judge replies', done, '—'],
    ['Explain failures', done, '—'],
  ]

  return (
    <>
      <Title>{done ? 'Audit complete.' : `Running ${tests} tests.`}</Title>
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
              <td>{ok ? '✓ Done' : i === 2 ? '⌕ Running' : '○ Waiting'}</td>
              <td className="text-right">{detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Actions>
        <Button variant="outline" onClick={() => nav('/rules')}>{done ? '← Rules' : 'Cancel'}</Button>
        {done ? <Button onClick={() => nav('/results')}>View results →</Button> : <span />}
      </Actions>
    </>
  )
}
