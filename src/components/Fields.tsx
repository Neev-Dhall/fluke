import { useEffect, useId, useState, type ReactNode } from 'react'

interface NumProps {
  label: string
  value: number
  onChange: (v: number) => void
  suffix?: string
  hint?: ReactNode
  step?: number
  min?: number
  max?: number
}

/** Number input that lets the user clear the box while typing. */
export function Num({ label, value, onChange, suffix, hint, step, min, max }: NumProps) {
  const id = useId()
  const [text, setText] = useState(Number.isFinite(value) ? String(value) : '')
  useEffect(() => {
    if (Number(text) !== value && Number.isFinite(value)) setText(String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="inputwrap">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={text}
          step={step}
          min={min}
          max={max}
          onChange={(e) => {
            setText(e.target.value)
            onChange(e.target.value === '' ? NaN : Number(e.target.value))
          }}
        />
        {suffix && <span className="suffix">{suffix}</span>}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  )
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
