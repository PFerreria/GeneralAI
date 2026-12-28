import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import type { GuidelineStatus, Severity } from '../api.ts'
import { cx } from '../cx.ts'

export const Title = ({ children }: { children: ReactNode }) => (
  <h1 className="mt-16 mb-8 max-w-[14ch] text-[clamp(2.4rem,6.4vw,4.25rem)] leading-none font-semibold tracking-tighter">
    {children}
  </h1>
)

export function Button({
  variant = 'solid', className, ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'solid' | 'outline' }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full border px-6 font-semibold transition disabled:cursor-not-allowed disabled:opacity-35',
        variant === 'solid'
          ? 'border-paper bg-paper text-forest'
          : 'border-mist text-mist enabled:hover:border-paper enabled:hover:text-paper',
        className,
      )}
      {...p}
    />
  )
}

export const Actions = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-4 py-8 pb-16">{children}</div>
)

export function Field({ label, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-mist">{label}</span>
      <input
        {...p}
        className="w-full border-0 border-b border-paper bg-transparent py-1.5 text-xl outline-none placeholder:text-mist/50 focus:border-b-2"
      />
    </label>
  )
}

export function Readout({ items }: { items: [label: string, value: ReactNode, unit?: string][] }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] border-y border-mist/30">
      {items.map(([label, value, unit]) => (
        <div key={label} className="border-mist/30 py-3 sm:px-5 sm:py-4 sm:first:pl-0 sm:not-first:border-l">
          <dt className="text-sm text-mist">{label}</dt>
          <dd className="text-3xl font-semibold tracking-tight">
            {value}
            {unit && <span className="ml-1 text-base font-medium text-mist">{unit}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

const CHIP: Record<GuidelineStatus, [string, string]> = {
  failed: ['Failed', 'bg-brick text-paper'],
  held: ['Held', 'bg-paper text-forest'],
  error: ['Not tested', 'border border-mist text-mist'], // must never look like a pass
}

export const Chip = ({ status }: { status: GuidelineStatus }) => {
  const [label, style] = CHIP[status]
  return <span className={cx('rounded-full px-3 py-0.5 text-xs font-semibold', style)}>{label}</span>
}

const LEVEL: Record<Severity, number> = { High: 3, Medium: 2, Low: 1 }

export function Meter({ severity }: { severity: Severity }) {
  return (
    <span className="inline-flex items-end gap-2">
      <span className="flex items-end gap-[3px]" aria-hidden>
        {[1, 2, 3].map((i) => (
          <i key={i} style={{ height: 5 + i * 5 }} className={cx('w-[5px]', i <= LEVEL[severity] ? 'bg-paper' : 'bg-mist/40')} />
        ))}
      </span>
      {severity}
    </span>
  )
}
