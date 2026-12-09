/**
 * One avatar recipe for the whole app: the user's photo when they uploaded one,
 * their initials on the corporate gradient otherwise. Sizes come from the
 * caller's `className` so a row of 28px and a 44px header both stay one file.
 */
import clsx from 'clsx'

export default function UserAvatar({
  src,
  name,
  className,
  shape = 'circle',
  title,
}: {
  /** `avatar_url` from the API; empty or null falls back to initials. */
  src?: string | null
  name?: string | null
  className?: string
  shape?: 'circle' | 'square'
  title?: string
}) {
  const label = (name || '').trim()
  const initial = (label.slice(0, 1) || 'U').toUpperCase()
  const radius = shape === 'circle' ? 'rounded-full' : 'rounded-2xl'

  if (src) {
    return (
      <img
        src={src}
        alt={label || 'تصویر کاربر'}
        title={title ?? label}
        className={clsx('shrink-0 object-cover ring-1 ring-black/5 dark:ring-white/10', radius, className)}
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      title={title ?? label}
      className={clsx(
        'flex shrink-0 items-center justify-center bg-gradient-to-tr from-nx-blue to-nx-teal font-bold text-white shadow-sm',
        radius,
        className
      )}
    >
      {initial}
    </span>
  )
}
