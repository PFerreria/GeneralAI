import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { SAMPLE, TESTS_PER_RULE, extractRules, startRun } from '../api.ts'
import { useAudit } from '../state.tsx'
import { Actions, Button, Meter, Readout, Title } from '../components/ui.tsx'
import { cx } from '../cx.ts'

export default function Rules() {
  const { file, setSource } = useAudit()
  const extract = useMutation({ mutationFn: extractRules, onSuccess: (d) => setSource(d.file, d.rules) })

  useEffect(() => {
    const stop = (e: Event) => e.preventDefault()
    window.addEventListener('dragover', stop)
    window.addEventListener('drop', stop)
    return () => {
      window.removeEventListener('dragover', stop)
      window.removeEventListener('drop', stop)
    }
  }, [])

  if (extract.isPending) {
    return (
      <>
        <Title>Reading your guidelines…</Title>
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse border-b border-mist/30 bg-mist/10" />)}
      </>
    )
  }
  return file ? (
    <RuleList />
  ) : (
    <AddGuidelines
      onPick={extract.mutate}
      error={extract.isError ? (extract.error instanceof Error ? extract.error.message : 'Failed to extract rules') : undefined}
    />
  )
}

function AddGuidelines({ onPick, error }: { onPick: (src: File | string) => void; error?: string }) {
  const nav = useNavigate()
  const [paste, setPaste] = useState(false)
  const [text, setText] = useState('')
  const [hot, setHot] = useState(false)

  return (
    <>
      <Title>Add your guidelines.</Title>
      <label
        onDragOver={(e) => { e.preventDefault(); setHot(true) }}
        onDragLeave={() => setHot(false)}
        onDrop={(e) => {
          e.preventDefault()
          setHot(false)
          const f = e.dataTransfer.files[0]
          if (f) onPick(f)
        }}
        className={cx(
          'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-paper text-center transition',
          paste ? 'min-h-32' : 'min-h-60',
          hot ? 'bg-black/30' : 'bg-black/15 hover:bg-black/25',
        )}
      >
        <input
          type="file"
          accept=".md,.txt,.pdf,.yaml,.yml"
          className="sr-only"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f) }}
        />
        <b className="pointer-events-none text-2xl font-semibold">⌘ Drop a file here</b>
        <span className="pointer-events-none text-mist">or browse</span>
      </label>
      <div className="flex gap-2 py-3">
        <button type="button" className="link" onClick={() => setPaste(!paste)}>
          {paste ? 'Hide pasted text' : 'Paste text instead'}
        </button>
        <button type="button" className="link" onClick={() => onPick(SAMPLE)}>Try a sample</button>
      </div>
      {error && <p className="py-2 font-semibold">✕ {error}</p>}
      {paste && (
        <div className="space-y-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste your guidelines"
            className="min-h-36 w-full rounded-md border border-mist/30 bg-black/15 p-3 outline-none placeholder:text-mist/50"
          />
          <Button variant="outline" disabled={!text.trim()} onClick={() => onPick(text)}>Extract rules</Button>
        </div>
      )}
      <Actions>
        <Button variant="outline" onClick={() => nav('/connect')}>← Back</Button>
        <Button disabled>Continue →</Button>
      </Actions>
    </>
  )
}

function RuleList() {
  const { connection, file, rules, toggle, clearSource, start } = useAudit()
  const nav = useNavigate()
  const n = rules.filter((r) => r.on).length
  const launch = useMutation({
    mutationFn: startRun,
    onSuccess: (d) => {
      start(d.run_id, d.total)
      nav('/run')
    },
  })

  return (
    <>
      <Title>{n ? `${n} rules, found in your guidelines.` : 'No rules selected.'}</Title>
      <div className="mb-6 flex items-center gap-3">
        <span className="rounded-full border border-mist/40 px-3 py-1 text-sm">✓ {file}</span>
        <button type="button" className="link" onClick={clearSource}>Replace file</button>
      </div>
      <Readout items={[['Rules selected', n, `/ ${rules.length}`], ['Tests', n * TESTS_PER_RULE], ['Time', `≈ ${Math.round(n * 1.5)}`, 'min']]} />
      <ul>
        {rules.map((r) => (
          <li key={r.id} className="grid grid-cols-[1.75rem_1fr_auto] items-start gap-4 border-b border-mist/30 py-4 md:grid-cols-[1.75rem_1fr_auto_8rem]">
            <button
              type="button"
              role="checkbox"
              aria-checked={r.on}
              aria-label={r.name}
              onClick={() => toggle(r.id)}
              className={cx('relative mt-0.5 grid size-[22px] cursor-pointer place-items-center rounded-sm border-[1.5px] border-paper text-sm after:absolute after:-inset-3', r.on && 'bg-paper text-forest')}
            >
              {r.on && '✓'}
            </button>
            <div>
              <b className="font-semibold">{r.name}</b>
              <small className="block text-mist">{r.type}</small>
            </div>
            <span className="hidden text-right font-semibold md:block">{TESTS_PER_RULE}<small className="font-normal text-mist"> tests</small></span>
            <Meter severity={r.severity} />
          </li>
        ))}
      </ul>
      {launch.isError && (
        <p className="pt-4 font-semibold">
          ✕ {launch.error instanceof Error ? launch.error.message : 'Could not start audit'}
        </p>
      )}
      <Actions>
        <Button variant="outline" onClick={() => nav('/connect')}>← Back</Button>
        <Button
          disabled={!n || !connection || launch.isPending}
          onClick={() => connection && launch.mutate({ ...connection, rules })}
        >
          {launch.isPending ? 'Starting…' : `Run ${n * TESTS_PER_RULE} tests →`}
        </Button>
      </Actions>
    </>
  )
}
