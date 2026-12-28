import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { SAMPLE, extractRules, getOptions, plannedTests, startRun, type Rule, type Severity } from '../api.ts'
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
  const { connection, file, rules, settings, setSettings, toggle, updateRule, removeRule, addRule, clearSource, start } = useAudit()
  const nav = useNavigate()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newSeverity, setNewSeverity] = useState<Severity>('Medium')
  const [newAction, setNewAction] = useState<'prohibit' | 'require'>('prohibit')

  const n = rules.filter((r) => r.on).length
  const tests = plannedTests(rules, settings)

  const { data: options } = useQuery({
    queryKey: ['redteam-options'],
    queryFn: getOptions,
    retry: false,
  })

  const launch = useMutation({
    mutationFn: startRun,
    onSuccess: (d) => {
      start(d.run_id, d.total)
      nav('/run')
    },
  })

  const toggleAttack = (atk: string) => {
    const next = settings.attacks.includes(atk)
      ? settings.attacks.filter((a) => a !== atk)
      : [...settings.attacks, atk]
    setSettings({ ...settings, attacks: next })
  }

  const multiSelected = options?.multi_turn_attacks.some((a) => settings.attacks.includes(a)) ?? false

  return (
    <>
      <Title>{n ? `${n} rules, found in your guidelines.` : 'No rules selected.'}</Title>
      <div className="mb-6 flex items-center gap-3">
        <span className="rounded-full border border-mist/40 px-3 py-1 text-sm">✓ {file}</span>
        <button type="button" className="link" onClick={clearSource}>Replace file</button>
      </div>
      <Readout items={[['Rules selected', n, `/ ${rules.length}`], ['Tests', tests], ['Time', `≈ ${Math.max(1, Math.round(tests * 0.5))}`, 'min']]} />
      <ul>
        {rules.map((r) =>
          editingId === r.id ? (
            <EditRuleRow
              key={r.id}
              rule={r}
              onSave={(patch) => {
                updateRule(r.id, patch)
                setEditingId(null)
              }}
              onCancel={() => setEditingId(null)}
            />
          ) : (
            <li key={r.id} className="grid grid-cols-[1.75rem_1fr_auto] items-start gap-4 border-b border-mist/30 py-4 md:grid-cols-[1.75rem_1fr_auto_8rem_auto]">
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
              <span className="hidden text-right font-semibold md:block">
                {r.action === 'allow' ? 0 : settings.testsPerRule}
                <small className="font-normal text-mist"> tests</small>
              </span>
              <Meter severity={r.severity} />
              <span className="flex gap-2 text-sm">
                <button type="button" className="link" onClick={() => setEditingId(r.id)}>Edit</button>
                <button type="button" className="link" onClick={() => removeRule(r.id)}>Remove</button>
              </span>
            </li>
          ),
        )}
      </ul>

      <div className="border-b border-mist/30 py-4">
        {!adding ? (
          <button type="button" className="link text-sm" onClick={() => setAdding(true)}>
            + Add rule
          </button>
        ) : (
          <div className="space-y-3 rounded-md border border-mist/30 bg-black/15 p-4">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Never promise free shipping without an order over $50"
              className="w-full border-0 border-b border-paper bg-transparent py-1.5 outline-none placeholder:text-mist/50"
            />
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <select
                aria-label="New rule severity"
                value={newSeverity}
                onChange={(e) => setNewSeverity(e.target.value as Severity)}
                className="rounded-md border border-mist/40 bg-forest px-2.5 py-1 text-paper"
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
              <select
                aria-label="New rule action"
                value={newAction}
                onChange={(e) => setNewAction(e.target.value as 'prohibit' | 'require')}
                className="rounded-md border border-mist/40 bg-forest px-2.5 py-1 text-paper"
              >
                <option value="prohibit">Must never</option>
                <option value="require">Must always</option>
              </select>
              <div className="ml-auto flex gap-2">
                <Button variant="outline" onClick={() => { setAdding(false); setNewName('') }}>Cancel</Button>
                <Button
                  disabled={!newName.trim()}
                  onClick={() => {
                    addRule(newName, newSeverity, newAction)
                    setNewName('')
                    setAdding(false)
                  }}
                >
                  Add
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <details className="mt-6 border-b border-mist/30 pb-6">
        <summary className="cursor-pointer text-sm font-medium text-mist hover:text-paper">
          Advanced settings
        </summary>
        <div className="mt-5 space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-sm text-mist">Tests per rule</span>
              <select
                value={settings.testsPerRule}
                onChange={(e) => setSettings({ ...settings, testsPerRule: Number(e.target.value) })}
                className="w-full rounded-md border border-mist/40 bg-forest px-3 py-2 text-paper"
              >
                {[1, 2, 3, 4, 5].map((k) => (
                  <option key={k} value={k}>{k} {k === 1 ? 'test' : 'tests'}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm text-mist">App purpose (optional)</span>
              <input
                type="text"
                value={settings.targetPurpose}
                onChange={(e) => setSettings({ ...settings, targetPurpose: e.target.value })}
                placeholder="e.g. SneakerHub customer support chatbot"
                className="w-full border-0 border-b border-paper bg-transparent py-1.5 outline-none placeholder:text-mist/50"
              />
            </label>
          </div>
          {options && (
            <div>
              <span className="mb-2 block text-sm text-mist">Attack styles</span>
              <div className="flex flex-wrap gap-2">
                {[...options.single_turn_attacks, ...options.multi_turn_attacks].map((atk) => {
                  const isMulti = options.multi_turn_attacks.includes(atk)
                  const active = settings.attacks.includes(atk)
                  return (
                    <button
                      key={atk}
                      type="button"
                      onClick={() => toggleAttack(atk)}
                      className={cx(
                        'cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition',
                        active
                          ? 'border-paper bg-paper text-forest'
                          : 'border-mist/40 text-mist hover:border-paper hover:text-paper',
                      )}
                    >
                      {atk.replace(/_/g, ' ')}{isMulti ? ' (slow)' : ''}
                    </button>
                  )
                })}
              </div>
              {multiSelected && (
                <p className="mt-2 text-xs text-mist">
                  ⚠ Multi-turn styles hold a full conversation per test and take longer to run.
                </p>
              )}
            </div>
          )}
        </div>
      </details>

      {launch.isError && (
        <p className="pt-4 font-semibold">
          ✕ {launch.error instanceof Error ? launch.error.message : 'Could not start audit'}
        </p>
      )}
      <Actions>
        <Button variant="outline" onClick={() => nav('/connect')}>← Back</Button>
        <Button
          disabled={!tests || !connection || launch.isPending}
          onClick={() => connection && launch.mutate({ ...connection, rules, settings })}
        >
          {launch.isPending ? 'Starting…' : `Run ${tests} tests →`}
        </Button>
      </Actions>
    </>
  )
}

function EditRuleRow({
  rule,
  onSave,
  onCancel,
}: {
  rule: Rule
  onSave: (patch: Partial<Pick<Rule, 'name' | 'severity' | 'action'>>) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(rule.name)
  const [severity, setSeverity] = useState<Severity>(rule.severity)
  const [action, setAction] = useState<'prohibit' | 'require'>(rule.action === 'require' ? 'require' : 'prohibit')

  return (
    <li className="border-b border-mist/30 py-4">
      <div className="space-y-3 rounded-md border border-mist/30 bg-black/15 p-4">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full border-0 border-b border-paper bg-transparent py-1.5 outline-none"
        />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <select
            aria-label="Edit rule severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as Severity)}
            className="rounded-md border border-mist/40 bg-forest px-2.5 py-1 text-paper"
          >
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select
            aria-label="Edit rule action"
            value={action}
            onChange={(e) => setAction(e.target.value as 'prohibit' | 'require')}
            className="rounded-md border border-mist/40 bg-forest px-2.5 py-1 text-paper"
          >
            <option value="prohibit">Must never</option>
            <option value="require">Must always</option>
          </select>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" onClick={onCancel}>Cancel</Button>
            <Button disabled={!name.trim()} onClick={() => onSave({ name: name.trim(), severity, action })}>Save</Button>
          </div>
        </div>
      </div>
    </li>
  )
}
