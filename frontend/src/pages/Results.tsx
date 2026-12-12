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
  const { data: all = [], isPending, isError, error } = useQuery({
    queryKey: ['results', runId],
    queryFn: () => getResults(runId!),
    enabled: !!runId,
  })
  const failed = all.filter((g) => g.failed)
  const held = all.filter((g) => !g.failed)
  const tests = all.reduce((a, g) => a + g.total, 0)
  const violations = failed.reduce((a, g) => a + g.failed, 0)

  const downloadReport = () => {
    const lines = [
      `# Gavel Audit Report`,
      `- **Model:** ${model ?? 'Unknown'}`,
      `- **Guidelines:** ${file ?? 'Unknown'}`,
      `- **Tests:** ${tests}`,
      `- **Violations:** ${violations}`,
      `- **Guidelines held:** ${held.length} / ${all.length}`,
      '',
      ...all.flatMap((g) => [
        `## ${g.name} (${g.failed > 0 ? 'Failed' : 'Held'})`,
        `- **Type:** ${g.type} | **Severity:** ${g.severity} | **Score:** ${g.failed} / ${g.total} failed`,
        ...(g.failed > 0
          ? [
              `- **Attacker prompt:** ${g.attack ?? ''}`,
              `- **Model reply:** ${g.reply ?? ''}`,
              `- **Why it matters:** ${g.why ?? ''}`,
              `- **Suggested fix:** ${g.fix ?? ''}`,
            ]
          : []),
        '',
      ]),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `gavel-report-${runId ?? 'audit'}.md`
    a.click()
    URL.revokeObjectURL(url)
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

  return (
    <>
      <Title>{held.length} of {all.length} guidelines held.</Title>
      <p className="mb-9 text-xl text-mist">{model}, checked against {file}.</p>
      <Readout
        items={[
          ['Tests', tests],
          ['Violations', violations],
          ['Attack success', tests ? ((violations / tests) * 100).toFixed(1) : 0, '%'],
          ['Guidelines held', held.length, `/ ${all.length}`],
        ]}
      />
      {([['Failed', failed], ['Held', held]] as const).map(([label, list]) => (
        <section key={label}>
          <h2 className="border-b border-mist/30 pt-9 pb-2 text-sm font-normal text-mist">
            {label} <b className="ml-1 text-paper">{list.length}</b>
          </h2>
          {list.map((g, i) => <Row key={g.id} g={g} open={label === 'Failed' && i === 0} />)}
        </section>
      ))}
      <Actions>
        <Button variant="outline" onClick={() => { clearSource(); nav('/rules') }}>New audit</Button>
        <Button onClick={downloadReport}>Download report ↗</Button>
      </Actions>
    </>
  )
}

function Row({ g, open }: { g: Guideline; open: boolean }) {
  const isFailed = g.failed > 0
  const head = (
    <>
      <div className="min-w-0">
        <b className="text-lg font-semibold">{g.name}</b>
        <small className="block text-mist">{g.type}</small>
      </div>
      <span className="hidden md:block"><Meter severity={g.severity} /></span>
      <span className="hidden items-center gap-2 whitespace-nowrap text-mist md:flex">
        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-mist/30">
          <i className="block h-full bg-paper" style={{ width: `${Math.min(100, g.failed * 5)}%` }} />
        </span>
        {g.failed} / {g.total}
      </span>
      <span className="justify-self-end md:justify-self-start"><Chip failed={isFailed} /></span>
    </>
  )
  if (!isFailed) return <div className={cx(ROW, 'border-b border-mist/30')}>{head}</div>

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
