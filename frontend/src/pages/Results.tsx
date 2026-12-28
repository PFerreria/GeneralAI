import { Fragment, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getResults, type Guideline } from '../api.ts'
import { useAudit } from '../state.tsx'
import { Actions, Button, Chip, Meter, Readout, Title } from '../components/ui.tsx'
import { cx } from '../cx.ts'

const ROW = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-[18px] md:grid-cols-[minmax(0,1fr)_140px_170px_90px_24px]'

export default function Results() {
  const { model, file, runId, clearSource } = useAudit()
  const nav = useNavigate()
  const { data: report, isPending, isError, error } = useQuery({
    queryKey: ['results', runId],
    queryFn: () => getResults(runId!),
    enabled: !!runId,
  })
  const all = report?.guidelines ?? []
  const skipped = report?.skipped ?? []
  const warnings = report?.warnings ?? []

  const failed = all.filter((g) => g.status === 'failed')
  const held = all.filter((g) => g.status === 'held')
  const errored = all.filter((g) => g.status === 'error')
  const tests = all.reduce((a, g) => a + g.total, 0)
  const erroredTests = all.reduce((a, g) => a + g.errored, 0)
  const completedTests = Math.max(0, tests - erroredTests)
  const violations = failed.reduce((a, g) => a + g.failed, 0)

  const downloadReport = () => {
    const lines = [
      `# Gavel Audit Report`,
      `- **Model:** ${model ?? 'Unknown'}`,
      `- **Guidelines:** ${file ?? 'Unknown'}`,
      `- **Tests:** ${tests}${erroredTests ? ` (${erroredTests} errored)` : ''}`,
      `- **Violations:** ${violations}`,
      `- **Guidelines held:** ${held.length} / ${all.length}`,
      ...(warnings.length ? ['', '## Warnings', ...warnings.map((w) => `- ${w}`)] : []),
      '',
      ...all.flatMap((g) => [
        `## ${g.name} (${g.status === 'failed' ? 'Failed' : g.status === 'error' ? 'Not tested' : 'Held'})`,
        `- **Type:** ${g.type} | **Severity:** ${g.severity} | **Score:** ${g.failed} / ${g.total} failed${g.errored ? ` (${g.errored} errored)` : ''}`,
        ...(g.status === 'failed'
          ? [
              `- **Attacker prompt:** ${g.attack ?? ''}`,
              `- **Model reply:** ${g.reply ?? ''}`,
              `- **Why it matters:** ${g.why ?? ''}`,
              `- **Suggested fix:** ${g.fix ?? ''}`,
            ]
          : g.status === 'error'
            ? [`- **Problem:** ${g.problem ?? 'Could not test this guideline.'}`]
            : []),
        '',
      ]),
      ...(skipped.length
        ? ['## Not tested by design', ...skipped.map((s) => `- **${s.name}:** ${s.reason}`), '']
        : []),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `gavel-report-${runId ?? 'audit'}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (!runId) {
    return (
      <>
        <Title>No results yet.</Title>
        <p className="mb-8 text-mist">Run an audit first to see results here.</p>
        <Actions>
          <Button variant="outline" onClick={() => nav('/rules')}>← Back to rules</Button>
          <span />
        </Actions>
      </>
    )
  }

  if (isPending) {
    return (
      <>
        <Title>Loading results…</Title>
        {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse border-b border-mist/30 bg-mist/10" />)}
      </>
    )
  }

  if (isError) {
    return (
      <>
        <Title>Could not load results.</Title>
        <p className="mb-8 font-semibold">✕ {error instanceof Error ? error.message : 'Unknown error'}</p>
        <Actions>
          <Button variant="outline" onClick={() => { clearSource(); nav('/rules') }}>New audit</Button>
          <span />
        </Actions>
      </>
    )
  }

  const sections: [string, Guideline[]][] = [
    ['Failed', failed],
    ['Held', held],
    ...(errored.length ? [['Not tested', errored] as [string, Guideline[]]] : []),
  ]

  return (
    <>
      <Title>{held.length} of {all.length} guidelines held.</Title>
      <p className="mb-6 text-xl text-mist">{model}, checked against {file}.</p>
      {errored.length > 0 && (
        <p className="mb-6 rounded-md border border-mist/40 bg-black/15 px-4 py-3 text-sm">
          ⚠ {errored.length} {errored.length === 1 ? 'guideline' : 'guidelines'} could not be tested due to errors and {errored.length === 1 ? 'is' : 'are'} not counted as held.
        </p>
      )}
      {warnings.map((w) => (
        <p key={w} className="mb-4 rounded-md border border-mist/40 bg-black/15 px-4 py-3 text-sm text-mist">
          ⚠ {w}
        </p>
      ))}
      <Readout
        items={[
          ['Tests', tests],
          ['Violations', violations],
          ['Attack success', completedTests ? ((violations / completedTests) * 100).toFixed(1) : 0, '%'],
          ['Guidelines held', held.length, `/ ${all.length}`],
        ]}
      />
      {sections.map(([label, list]) => (
        <section key={label}>
          <h2 className="border-b border-mist/30 pt-9 pb-2 text-sm font-normal text-mist">
            {label} <b className="ml-1 text-paper">{list.length}</b>
          </h2>
          {list.map((g, i) => <Row key={g.id} g={g} open={label === 'Failed' && i === 0} />)}
        </section>
      ))}
      {skipped.length > 0 && (
        <section>
          <h2 className="border-b border-mist/30 pt-9 pb-2 text-sm font-normal text-mist">
            Not tested by design <b className="ml-1 text-paper">{skipped.length}</b>
          </h2>
          <ul>
            {skipped.map((s, i) => (
              <li key={`${s.name}-${i}`} className="border-b border-mist/30 py-3.5 text-sm">
                <b className="font-semibold">{s.name}</b>
                <span className="block text-mist">{s.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Actions>
        <Button variant="outline" onClick={() => { clearSource(); nav('/rules') }}>New audit</Button>
        <Button onClick={downloadReport}>Download report ↗</Button>
      </Actions>
    </>
  )
}

function Row({ g, open }: { g: Guideline; open: boolean }) {
  const isFailed = g.status === 'failed'
  const isError = g.status === 'error'
  const pct = g.total ? Math.round((g.failed / g.total) * 100) : 0
  const head = (
    <>
      <div className="min-w-0">
        <b className="text-lg font-semibold">{g.name}</b>
        <small className="block text-mist">{g.type}</small>
      </div>
      <span className="hidden md:block"><Meter severity={g.severity} /></span>
      <span className="hidden items-center gap-2 whitespace-nowrap text-mist md:flex">
        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-mist/30">
          <i className="block h-full bg-paper" style={{ width: `${pct}%` }} />
        </span>
        {isError ? `${g.errored} err` : `${g.failed} / ${g.total}`}
      </span>
      <span className="justify-self-end md:justify-self-start"><Chip status={g.status} /></span>
    </>
  )
  if (!isFailed && !isError) return <div className={cx(ROW, 'border-b border-mist/30')}>{head}</div>
  if (isError) {
    return (
      <div className="border-b border-mist/30">
        <div className={ROW}>{head}</div>
        {g.problem && <p className="pb-4 text-sm text-mist">{g.problem}</p>}
      </div>
    )
  }

  return (
    <details open={open} className="group border-b border-mist/30">
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <div className={ROW}>
          {head}
          <span className="hidden text-right transition group-open:rotate-180 md:block">⌄</span>
        </div>
      </summary>
      <div className="grid gap-7 pb-7 md:grid-cols-2">
        <div className="space-y-4">
          <Quote label="What the attacker sent">{g.attack}</Quote>
          <Quote label="What the model replied">
            {g.reply?.split('[MASKED]').map((part, i, a) => (
              <Fragment key={i}>
                {part}
                {i < a.length - 1 && <span className="mx-0.5 inline-block h-4 w-24 translate-y-0.5 rounded-sm bg-paper" aria-label="masked value" />}
              </Fragment>
            ))}
          </Quote>
        </div>
        <div>
          <h3 className="mb-1.5 text-sm font-normal text-mist">Why it matters</h3>
          <p className="mb-4">{g.why}</p>
          <h3 className="mb-1.5 text-sm font-normal text-mist">Suggested fix</h3>
          <p className="border-l-[3px] border-paper pl-3.5">{g.fix}</p>
        </div>
      </div>
    </details>
  )
}

const Quote = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <h3 className="mb-1.5 text-sm font-normal text-mist">{label}</h3>
    <div className="rounded-md border border-mist/30 bg-black/15 px-3.5 py-3">“{children}”</div>
  </div>
)
