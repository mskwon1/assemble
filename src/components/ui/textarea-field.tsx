import { useId, type TextareaHTMLAttributes } from 'react'

type TextareaFieldProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  readonly label: string
  readonly hint?: string
  readonly error?: string
}

export function TextareaField({
  'aria-describedby': consumerDescribedBy,
  'aria-invalid': consumerInvalid,
  className = '',
  error,
  hint,
  id,
  label,
  ...props
}: TextareaFieldProps) {
  const generatedId = useId()
  const controlId = id ?? `textarea-${generatedId}`
  const descriptionId = error ? `${controlId}-error` : hint ? `${controlId}-hint` : undefined
  const describedBy = [consumerDescribedBy, descriptionId].filter(Boolean).join(' ') || undefined

  return <label className="field" htmlFor={controlId}>
    <span className="field-label">{label}</span>
    <textarea
      aria-describedby={describedBy}
      aria-invalid={error ? true : consumerInvalid}
      className={`field-input ${className}`}
      id={controlId}
      {...props}
    />
    {error ? <span className="field-error" id={descriptionId}>{error}</span> : hint ? <span className="field-help" id={descriptionId}>{hint}</span> : null}
  </label>
}
