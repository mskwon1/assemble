import { forwardRef, type ButtonHTMLAttributes } from 'react'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  readonly variant?: ButtonVariant
  readonly compact?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className = '', compact = false, type = 'button', variant = 'primary', ...props },
  ref,
) {
  return <button className={`button button-${variant}${compact ? ' button-compact' : ''} ${className}`} ref={ref} type={type} {...props} />
})
