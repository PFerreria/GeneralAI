import { useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { testConnection } from '../api.ts'
import { useAudit } from '../state.tsx'
import { Actions, Button, Field, Title } from '../components/ui.tsx'

export default function Connect() {
  const { connection, setConnection } = useAudit()
  const nav = useNavigate()
  const [f, setF] = useState({
    endpoint: connection?.endpoint ?? '',
    apiKey: connection?.apiKey ?? '',
    model: connection?.model ?? '',
  })
  const test = useMutation({
    mutationFn: testConnection,
    onSuccess: () => setConnection({ endpoint: f.endpoint.trim(), apiKey: f.apiKey, model: f.model.trim() }),
  })

  const bind = (k: keyof typeof f) => ({
    value: f[k],
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      setF({ ...f, [k]: e.target.value })
      test.reset()
      setConnection(undefined)
    },
  })

  return (
    <>
      <Title>Connect your model.</Title>
      <div className="max-w-xl space-y-6 border-b border-mist/30 pb-10">
        <Field label="Endpoint" placeholder="https://api.example.com/v1" {...bind('endpoint')} />
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="API key" type="password" autoComplete="off" {...bind('apiKey')} />
          <Field label="Model" {...bind('model')} />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Button
            variant="outline"
            disabled={!Object.values(f).every(Boolean) || test.isPending}
            onClick={() => test.mutate(f)}
          >
            {test.isPending ? 'Testing…' : '↻ Test connection'}
          </Button>
          {connection && <span className="font-semibold">✓ Reachable{test.data && ` · ${test.data.latencyMs} ms`}</span>}
          {test.isError && (
            <span className="font-semibold">
              ✕ {test.error instanceof Error ? test.error.message : 'Couldn’t connect'}
            </span>
          )}
        </div>
      </div>
      <Actions>
        <span />
        <Button disabled={!connection} onClick={() => nav('/rules')}>Continue →</Button>
      </Actions>
    </>
  )
}
