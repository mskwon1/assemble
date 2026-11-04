import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  readonly label: string
  readonly hint?: string
  readonly error?: string
}

export function Field({
  'aria-describedby': consumerDescribedBy,
  'aria-invalid': consumerInvalid,
  className = '',
  error,
  hint,
  id,
  label,
  ...props
}: FieldProps) {
  const generatedId = useId()
  const controlId = id ?? `field-${generatedId}`
  const descriptionId = error ? `${controlId}-error` : hint ? `${controlId}-hint` : undefined
  const describedBy = [consumerDescribedBy, descriptionId].filter(Boolean).join(' ') || undefined

  return <label className="field" htmlFor={controlId}>
    <span className="field-label">{label}</span>
    <input
      aria-describedby={describedBy}
      aria-invalid={error ? true : consumerInvalid}
      className={`field-input ${className}`}
      id={controlId}
      {...props}
    />
    {error ? <span className="field-error" id={descriptionId}>{error}</span> : hint ? <span className="field-help" id={descriptionId}>{hint}</span> : null}
  </label>
}

export function FieldGroup({ children }: { readonly children: ReactNode }) {
  return <div className="stack-small">{children}</div>
}
