import type { CSSProperties, ReactNode } from 'react'
import { SegmentedControl } from 'glisse'

export interface SegmentedOption {
  value: string
  label: ReactNode
}

interface RtlSegmentedProps {
  items: SegmentedOption[]
  value: string | null
  onValueChange: (value: string) => void
  /** The group's name for screen readers. */
  label: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
  style?: CSSProperties
  /** Spread the segments over the full width, one equal share each. */
  fit?: boolean
}

/**
 * Glisse lays its segmented control out left-to-right and moves the selection
 * with `--lg-index`, so in this right-to-left app the thumb lands on the wrong
 * option and the first option sits on the left. Hosting the control in an LTR
 * box and feeding it the options reversed fixes both. Every RTL segmented
 * control in the app goes through here, so the workaround stays in one place.
 *
 * The host must stay a plain flex box: Glisse's lens grows out of the track,
 * so anything that clips (overflow) or nests it an extra level distorts it.
 */
export default function RtlSegmented({
  items,
  value,
  onValueChange,
  label,
  size = 'md',
  className = '',
  style,
  fit = false,
}: RtlSegmentedProps) {
  const ordered = [...items].reverse()

  return (
    <div
      dir="ltr"
      className={`nx-segmented ${fit ? 'nx-segmented-fit' : ''} ${className}`.trim()}
      style={fit ? ({ '--nx-seg-count': items.length, ...style } as CSSProperties) : style}
    >
      <SegmentedControl
        aria-label={label}
        size={size}
        items={ordered}
        value={value}
        onValueChange={onValueChange}
        style={style}
      />
    </div>
  )
}
