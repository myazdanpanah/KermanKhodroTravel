/**
 * NEXIVO shared UI kit.
 *
 * Every screen composes its chrome from these primitives instead of inventing
 * its own card, button, tab strip or empty state. One recipe per element means
 * a change here shows up everywhere, and no page drifts into its own look.
 *
 * Tokens only — no raw hex, no per-page colour palettes.
 */
import {
  Children,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ElementType,
  type KeyboardEventHandler,
  type ReactNode,
} from 'react'
import clsx from 'clsx'
import {
  Button as GlisseButton,
  Checkbox,
  Combobox,
  ContextMenu as GlisseContextMenu,
  Modal,
  Progress,
  SearchField,
  Slider,
  Spinner,
  Switch,
} from 'glisse'
import { AlertTriangle, RefreshCw, X } from 'lucide-react'
import RtlSegmented, { type SegmentedOption } from '../RtlSegmented'

/* Glisse's own primitives, re-exported so a screen imports its loading,
   progress and dialog chrome from the kit and never hand-rolls it again. */
export { Checkbox, Modal, Progress, Slider, Spinner, Switch }

/* ── Dialog ──────────────────────────────────────────────────────────────── */

/**
 * The one modal dialog of the system: Glisse's Modal, unchanged in behaviour,
 * so a screen never builds its own `fixed inset-0` backdrop again. Text only —
 * no glyph in the top bar; the footer holds the two buttons.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  children,
  footer,
  size = 'md',
  className,
  dismissible = true,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  className?: string
  /** Escape / press outside closes it. */
  dismissible?: boolean
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      size={size}
      className={className}
      closeButton={false}
      dismissible={dismissible}
      footer={footer}
    >
      {children}
    </Modal>
  )
}

/* ── Combobox ────────────────────────────────────────────────────────────── */

export interface ComboBoxOption {
  value: string
  label: string
  disabled?: boolean
}

/**
 * Glisse's Combobox behind the form's contract: the rest of the app keeps
 * plain string state, where "" means nothing chosen and Glisse speaks null.
 */
export function ComboBox({
  items,
  value,
  onChange,
  onInputChange,
  allowCustom = false,
  placeholder,
  ariaLabel,
  className,
  disabled,
  size = 'lg',
}: {
  items: ComboBoxOption[]
  value: string
  onChange: (value: string) => void
  /** The typed text, for the fields that also accept a name not yet listed. */
  onInputChange?: (text: string) => void
  /** Keep text that is not in the list as the value, instead of clearing it. */
  allowCustom?: boolean
  placeholder?: string
  ariaLabel: string
  className?: string
  disabled?: boolean
  /** Its field's height, to match the field it sits beside. */
  size?: 'sm' | 'md' | 'lg'
}) {
  // Glisse clears text that matches no item. Adding the typed value as its own
  // option makes it a real choice, so the field keeps it on blur and on reopen.
  const custom =
    allowCustom && value.trim() !== '' && !items.some((item) => item.value === value)
  const options = custom ? [...items, { value, label: value }] : items
  return (
    <Combobox
      aria-label={ariaLabel}
      size={size}
      items={options}
      value={value || null}
      onValueChange={(next) => onChange(next ?? '')}
      onInputValueChange={
        allowCustom
          ? (text) => {
              if (onInputChange) onInputChange(text)
              else onChange(text)
            }
          : onInputChange
      }
      placeholder={placeholder}
      empty={allowCustom ? 'موردی در فهرست نیست؛ همین نام استفاده می‌شود' : 'موردی یافت نشد'}
      className={clsx('w-full', className)}
      disabled={disabled}
    />
  )
}

/* ── Select ──────────────────────────────────────────────────────────────── */

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

/** The text of an `<option>` label, however it is composed. */
function flattenText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(flattenText).join('')
  if (isValidElement(node)) return flattenText((node.props as { children?: ReactNode }).children)
  return ''
}

function optionsFromChildren(children: ReactNode, out: SelectOption[] = []): SelectOption[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    const props = child.props as {
      value?: string | number
      disabled?: boolean
      children?: ReactNode
    }
    if (child.type === 'optgroup') {
      optionsFromChildren(props.children, out)
      return
    }
    if (child.type !== 'option') return
    const label = flattenText(props.children)
    out.push({ value: String(props.value ?? label), label, disabled: props.disabled })
  })
  return out
}

/* Only placement survives: the frame, ink and radius of the field come from
   Glisse, never from the className a native select used to carry. */
const SELECT_LAYOUT = /^(col-span-|flex-1$|flex-none$|order-|self-|mt-|mb-|mx-auto$|max-w-|min-w-)/

/**
 * Glisse's Combobox behind the native `<Select>` contract: `<option>` children,
 * an `onChange(event)` handler and plain string state. A screen swaps its tag
 * for this one and keeps the rest of the form untouched.
 *
 * `value` is the chosen option's value, `""` for none; `defaultValue` makes it
 * uncontrolled. When an option has the empty value, its label is the field's
 * placeholder, exactly as a native select would show it.
 */
export function Select({
  value,
  defaultValue,
  onChange,
  children,
  className,
  disabled,
  id,
  name,
  placeholder,
  ariaLabel,
  size = 'md',
}: {
  value?: string | number | null
  defaultValue?: string | number | null
  onChange?: (event: { target: { value: string; name?: string } }) => void
  children?: ReactNode
  className?: string
  disabled?: boolean
  id?: string
  name?: string
  placeholder?: string
  ariaLabel?: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const items = optionsFromChildren(children)
  const [uncontrolled, setUncontrolled] = useState(defaultValue != null ? String(defaultValue) : '')
  const selected = value !== undefined ? String(value ?? '') : uncontrolled
  const layout = (className ?? '')
    .split(/\s+/)
    .filter((token) => token && SELECT_LAYOUT.test(token))
    .join(' ')
  const emptyOption = items.find((item) => item.value === '')

  return (
    <Combobox
      aria-label={ariaLabel ?? 'انتخاب'}
      size={size}
      id={id}
      name={name}
      items={items}
      value={selected || null}
      onValueChange={(next) => {
        const nextValue = next ?? ''
        if (value === undefined) setUncontrolled(nextValue)
        onChange?.({ target: { value: nextValue, name } })
      }}
      placeholder={placeholder ?? emptyOption?.label}
      empty="موردی یافت نشد"
      className={clsx('w-full', layout)}
      disabled={disabled}
    />
  )
}

/* ── Several chosen values ───────────────────────────────────────────────── */

/**
 * A field for several named values, such as the tags of a letter: Glisse's
 * Combobox adds one, and the chosen names sit under it as chips that can be
 * removed. With `allowCreate`, a name the list does not offer yet is typed and
 * added with Enter.
 */
export function TagPicker({
  value,
  onChange,
  items,
  allowCreate = false,
  placeholder,
  ariaLabel,
  className,
}: {
  value: string[]
  onChange: (next: string[]) => void
  items: SelectOption[]
  /** Lets the person add a name that is not in the list yet. */
  allowCreate?: boolean
  placeholder?: string
  ariaLabel: string
  className?: string
}) {
  const [typed, setTyped] = useState('')
  const offered = items.filter((item) => !value.includes(item.value))
  const newName = typed.trim()
  const canAddTyped = allowCreate && newName !== '' && !value.includes(newName)

  const add = (next: string) => {
    const name = next.trim()
    if (!name || value.includes(name)) return
    onChange([...value, name])
    setTyped('')
  }

  return (
    <div className={clsx('w-full space-y-1.5', className)}>
      <Combobox
        aria-label={ariaLabel}
        size="md"
        items={offered}
        value={null}
        inputValue={typed}
        onInputValueChange={setTyped}
        onValueChange={(next) => add(next ?? '')}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && canAddTyped) {
            event.preventDefault()
            add(typed)
          }
        }}
        placeholder={placeholder}
        empty={canAddTyped ? `افزودن «${newName}» با Enter` : 'موردی یافت نشد'}
        className="w-full"
      />
      {value.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {value.map((name) => (
            <Chip key={name} className="gap-1">
              {name}
              <button
                type="button"
                onClick={() => onChange(value.filter((item) => item !== name))}
                aria-label={`حذف ${name}`}
                className="text-nx-muted dark:text-nx-mist transition hover:text-nx-danger-600"
              >
                <X className="h-3 w-3" />
              </button>
            </Chip>
          ))}
        </div>
      )}
    </div>
  )
}

/* ── Search ──────────────────────────────────────────────────────────────── */

/**
 * The one search box of the system: Glisse's SearchField (its magnifier,
 * clear button and glass field) behind a plain string contract, so a screen
 * writes `value` and `onChange(next)` and never hand-builds the field again.
 */
export function SearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
  size = 'md',
  disabled,
  onKeyDown,
  autoFocus,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  ariaLabel?: string
  className?: string
  size?: 'sm' | 'md' | 'lg'
  disabled?: boolean
  /** Kept for the lists that submit on Enter rather than filtering as you type. */
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>
  autoFocus?: boolean
}) {
  return (
    <SearchField
      aria-label={ariaLabel ?? placeholder ?? 'جستجو'}
      size={size}
      value={value}
      onValueChange={onChange}
      placeholder={placeholder}
      className={clsx('w-full', className)}
      disabled={disabled}
      onKeyDown={onKeyDown}
      autoFocus={autoFocus}
    />
  )
}

/** A small figure card: one label, one value, one recipe everywhere. */
export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
  className,
}: {
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
  tone?: 'neutral' | 'debit' | 'credit' | 'accent'
  className?: string
}) {
  const tones = {
    neutral: 'text-nx-navy dark:text-white',
    debit: 'text-rose-600 dark:text-rose-400',
    credit: 'text-emerald-600 dark:text-emerald-400',
    accent: 'text-nx-blue dark:text-blue-400',
  }

  return (
    <div
      className={clsx(
        'rounded-xl border border-white/45 bg-white/45 p-3.5 dark:border-white/10 dark:bg-white/5',
        className
      )}
    >
      <span className="block text-[11px] text-nx-muted dark:text-nx-mist">{label}</span>
      <p className={clsx('mt-1 truncate text-sm font-bold sm:text-base', tones[tone])}>{value}</p>
      {hint ? <span className="mt-0.5 block text-[10px] text-nx-muted dark:text-nx-mist">{hint}</span> : null}
    </div>
  )
}

/** One loading row for every ledger table, drawn with Glisse's Spinner. */
export function TableLoading({
  colSpan,
  label = 'در حال بارگذاری…',
}: {
  colSpan: number
  label?: string
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-8 text-center">
        <span className="inline-flex items-center gap-2 text-xs text-nx-muted dark:text-nx-mist">
          <Spinner size="sm" aria-label={label} />
          {label}
        </span>
      </td>
    </tr>
  )
}

/* ── Surface ─────────────────────────────────────────────────────────────── */

type SurfacePadding = 'none' | 'sm' | 'md' | 'lg'

const SURFACE_PADDING: Record<SurfacePadding, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-5',
  lg: 'p-6',
}

interface SurfaceProps {
  children: ReactNode
  className?: string
  /** Inner padding; `none` for flush tables and lists. */
  padding?: SurfacePadding
  as?: ElementType
  style?: CSSProperties
  onClick?: () => void
}

/** The one card surface of the system. */
export function Surface({ children, className, padding = 'md', as: Tag = 'div', style, onClick }: SurfaceProps) {
  return (
    <Tag
      style={style}
      onClick={onClick}
      className={clsx(
        'rounded-xl border border-nx-border bg-white dark:border-nx-navy-border dark:bg-nx-navy',
        SURFACE_PADDING[padding],
        className
      )}
    >
      {children}
    </Tag>
  )
}

/** Heading row inside a Surface. */
export function SurfaceHeader({
  title,
  subtitle,
  icon: Icon,
  actions,
  className,
}: {
  title: ReactNode
  subtitle?: ReactNode
  icon?: ElementType
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={clsx('flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="flex min-w-0 items-center gap-2">
        {Icon ? <Icon className="h-4 w-4 shrink-0 text-nx-blue" aria-hidden="true" /> : null}
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-nx-navy dark:text-white">{title}</h3>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-nx-muted dark:text-nx-mist">{subtitle}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  )
}

/* ── Page header ─────────────────────────────────────────────────────────── */

interface PageHeaderProps {
  title: ReactNode
  subtitle?: ReactNode
  icon?: ElementType
  actions?: ReactNode
  /** Extra content under the title (hints, filters). */
  children?: ReactNode
  className?: string
}

/** Every page opens with this header — same icon, title, subtitle, actions. */
export function PageHeader({ title, subtitle, icon: Icon, actions, children, className }: PageHeaderProps) {
  return (
    <div className={clsx('flex flex-wrap items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-lg font-bold text-nx-navy dark:text-white">
          {Icon ? <Icon className="h-5 w-5 shrink-0 text-nx-blue" aria-hidden="true" /> : null}
          <span className="truncate">{title}</span>
        </h1>
        {subtitle ? (
          <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">{subtitle}</p>
        ) : null}
        {children}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

/* ── Button ──────────────────────────────────────────────────────────────── */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'bare'
type ButtonSize = 'sm' | 'md'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: ElementType
  /** Busy with what it was pressed for: Glisse swaps the icon for a Spinner. */
  loading?: boolean
}

/**
 * The kit's button is Glisse's: filled with the accent for the primary action,
 * glass for everything else, red glass for destructive ones.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  icon: Icon,
  className,
  children,
  type = 'button',
  loading,
  ...rest
}: ButtonProps) {
  // A lone icon child is an icon-only button: Glisse draws it as a circle when
  // the icon comes through `icon` rather than as the label.
  const onlyIcon =
    !Icon &&
    Children.count(children) === 1 &&
    isValidElement(children) &&
    typeof children.type !== 'string'

  // A row or a card is a button that must not look like one: `bare` is a plain
  // button element, so the caller's layout and surface classes rule it entirely.
  if (variant === 'bare') {
    return (
      <button type={type} className={className} {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}>
        {children}
      </button>
    )
  }

  return (
    <GlisseButton
      type={type}
      size={size}
      variant={variant === 'primary' ? 'filled' : 'glass'}
      destructive={variant === 'danger'}
      loading={loading}
      icon={
        Icon ? (
          <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
        ) : onlyIcon ? (
          children
        ) : undefined
      }
      className={clsx(
        'font-medium',
        variant === 'ghost' && 'nx-btn-quiet',
        className
      )}
      {...rest}
    >
      {onlyIcon ? null : children}
    </GlisseButton>
  )
}

/* ── Chips & status pills ────────────────────────────────────────────────── */

export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-md bg-nx-cream px-2 py-1 text-[10px] font-semibold text-nx-muted',
        'dark:bg-nx-navy-elevated dark:text-nx-mist',
        className
      )}
    >
      {children}
    </span>
  )
}

type PillTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

const PILL_TONES: Record<PillTone, string> = {
  neutral: 'bg-nx-cream text-nx-muted dark:bg-nx-navy-elevated dark:text-nx-mist',
  info: 'bg-nx-blue/10 text-nx-blue dark:bg-nx-blue/20',
  success:
    'bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal dark:bg-nx-teal/20',
  warning:
    'bg-nx-warning-100 text-nx-warning-700 dark:bg-nx-warning-900 dark:text-nx-warning-300',
  danger: 'bg-nx-danger-100 text-nx-danger-700 dark:bg-nx-danger-900 dark:text-nx-danger-300',
}

const PILL_DOTS: Record<PillTone, string> = {
  neutral: 'bg-nx-muted',
  info: 'bg-nx-blue',
  success: 'bg-nx-teal',
  warning: 'bg-nx-warning-500',
  danger: 'bg-nx-danger-500',
}

export function StatusPill({
  tone = 'neutral',
  children,
  dot = false,
  className,
}: {
  tone?: PillTone
  children: ReactNode
  dot?: boolean
  className?: string
}) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold',
        PILL_TONES[tone],
        className
      )}
    >
      {dot ? <span className={clsx('h-1.5 w-1.5 rounded-full', PILL_DOTS[tone])} /> : null}
      {children}
    </span>
  )
}

/* ── Segmented tabs ──────────────────────────────────────────────────────── */

/**
 * The only tab strip of the system (RTL-correct Glisse segmented control).
 *
 * `fit` spreads the options over the full width, one equal share each, so a
 * long label stays on one line and the strip never scrolls sideways. Without
 * it a segment keeps Glisse's fixed width, which suits a short strip that
 * sits beside other controls.
 */
export function SegmentedTabs({
  items,
  value,
  onChange,
  label,
  size = 'sm',
  fit = false,
  className,
  style,
}: {
  items: SegmentedOption[]
  value: string | null
  onChange: (value: string) => void
  label: string
  size?: 'sm' | 'md' | 'lg'
  fit?: boolean
  className?: string
  style?: CSSProperties
}) {
  if (fit) {
    // A wide strip cannot stay on one line on a phone or a small tablet: nine
    // equal shares leave no room for a word. There the same options arrive as
    // the kit's combobox, one line and no sideways scroll, as on FilterTabs.
    return (
      <div className={className} style={style}>
        <div className="hidden lg:block">
          <RtlSegmented
            label={label}
            size={size}
            fit
            value={value}
            onValueChange={onChange}
            items={items}
          />
        </div>
        <div className="lg:hidden">
          <ComboBox
            ariaLabel={label}
            value={value ?? ''}
            onChange={onChange}
            items={items.map((item) => ({ value: item.value, label: flattenText(item.label) }))}
          />
        </div>
      </div>
    )
  }

  return (
    <RtlSegmented
      label={label}
      size={size}
      className={className}
      style={style}
      value={value}
      onValueChange={onChange}
      items={items}
    />
  )
}

/**
 * A filter band: the same segmented tabs on desktop, and below `sm` one
 * Glisse combobox. A tab strip cannot be swiped mid-page reliably in an RTL
 * layout, so on phones the user picks the filter from a list instead.
 */
export function FilterTabs({
  items,
  value,
  onChange,
  label,
  className,
  tabWidth = 112,
}: {
  /** `searchLabel` is the plain text the phone combobox uses for a label that
   *  also carries a figure or a dot. */
  items: (SegmentedOption & { searchLabel?: string })[]
  value: string | null
  onChange: (value: string) => void
  label: string
  className?: string
  /** Width of one segment in pixels. Narrow it when the strip sits in a
   *  column that cannot hold every option at the default 112px. */
  tabWidth?: number
}) {
  return (
    <div className={className}>
      <div className="hidden sm:block">
        <SegmentedTabs
          items={items}
          value={value}
          onChange={onChange}
          label={label}
          /* A filter carries a figure or a count, so its label is wider than
             Glisse's 84px slot. At 112px every bucket name stays on one line. */
          style={{ '--lg-tab-width': `${tabWidth}px` } as CSSProperties}
        />
      </div>
      {/* One line on a phone too: the combobox names its filter for assistive
          tech and shows the current choice, so no label sits above it. */}
      <div className="sm:hidden">
        <ComboBox
          ariaLabel={label}
          value={value ?? ''}
          onChange={onChange}
          items={items.map((item) => ({
            value: item.value,
            label:
              item.searchLabel ??
              (typeof item.label === 'string' ? item.label : String(item.value)),
          }))}
        />
      </div>
    </div>
  )
}

/* ── Filter bar ──────────────────────────────────────────────────────────── */

/**
 * The row of filters above a list. Items keep their own width and the row
 * wraps onto a second control line when the space runs out: a sideways
 * scrollbar cut into the last filter and hid the ones past the edge, so every
 * filter is on screen instead.
 */
export function FilterBar({
  children,
  className,
  label,
}: {
  children: ReactNode
  className?: string
  /** Names the filter row for assistive technology. */
  label?: string
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={clsx('flex flex-wrap items-center gap-2', className)}
    >
      {children}
    </div>
  )
}

/* ── Right-click menu ────────────────────────────────────────────────────── */

export interface ContextMenuItem {
  label: string
  icon?: ElementType
  onSelect?: () => void
  destructive?: boolean
  disabled?: boolean
}

export type ContextMenuEntry = ContextMenuItem | 'separator'

/**
 * Glisse's context menu for any area of the app: a right click (or a press and
 * hold on a phone) opens the same card of glass Glisse uses everywhere, grown
 * out of the point. Screens pass plain entries and keep their own handlers.
 */
export function ContextMenuArea({
  items,
  label,
  children,
  className,
}: {
  items: ContextMenuEntry[]
  /** Names the area and its menu for assistive technology. */
  label: string
  children: ReactNode
  className?: string
}) {
  const entries = items.map((entry) => {
    if (entry === 'separator') return 'separator' as const
    const Icon = entry.icon
    return {
      label: entry.label,
      icon: Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : undefined,
      onSelect: entry.onSelect,
      destructive: entry.destructive,
      disabled: entry.disabled,
    }
  })

  return (
    <GlisseContextMenu aria-label={label} items={entries} className={className}>
      {children}
    </GlisseContextMenu>
  )
}

/* ── Form field ──────────────────────────────────────────────────────────── */

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  shakeKey,
  children,
  className,
}: {
  label: ReactNode
  htmlFor?: string
  hint?: ReactNode
  /** A message makes the field the cause of the error: red title, one small shake. */
  error?: ReactNode
  required?: boolean
  /** Change it to shake an already red field again, on a second failed submit. */
  shakeKey?: number
  children: ReactNode
  className?: string
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const flagged = Boolean(error)
  useEffect(() => {
    if (!flagged) return
    const el = boxRef.current
    if (!el) return
    el.classList.remove('animate-nx-shake')
    void el.offsetWidth
    el.classList.add('animate-nx-shake')
  }, [flagged, shakeKey])
  return (
    <div ref={boxRef} className={clsx('space-y-1.5', className)}>
      <label
        htmlFor={htmlFor}
        className={clsx(
          'block text-xs font-medium',
          flagged ? 'text-nx-danger-600' : 'text-nx-navy dark:text-nx-mist'
        )}
      >
        {label}
        {required ? <span className="text-nx-danger-600"> *</span> : null}
      </label>
      {children}
      {error ? (
        <p className="text-[11px] text-nx-danger-600">{error}</p>
      ) : hint ? (
        <p className="text-[11px] text-nx-muted dark:text-nx-mist">{hint}</p>
      ) : null}
    </div>
  )
}

/** Shared input styling for native inputs/selects/textarea. */
export const inputClass =
  'w-full min-h-[2.5rem] rounded-lg border border-nx-border bg-white px-3 py-2 text-[13px] leading-6 text-nx-navy shadow-sm transition placeholder:text-nx-muted focus:border-nx-blue focus:outline-none focus:ring-1 focus:ring-nx-blue disabled:opacity-60 dark:border-nx-navy-border dark:bg-nx-navy dark:text-white'

/* ── Empty state & skeleton ──────────────────────────────────────────────── */

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ElementType
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={clsx(
        'flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-nx-border bg-white/60 px-6 py-12 text-center',
        'dark:border-nx-navy-border dark:bg-nx-navy/60',
        className
      )}
    >
      {Icon ? <Icon className="h-8 w-8 text-nx-muted dark:text-nx-mist" aria-hidden="true" /> : null}
      <h3 className="text-sm font-bold text-nx-navy dark:text-white">{title}</h3>
      {description ? (
        <p className="max-w-md text-xs leading-6 text-nx-muted dark:text-nx-mist">{description}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}

/** Shimmering placeholder — one skeleton for the whole app. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('nx-skeleton rounded-xl', className)} aria-hidden="true" />
}

/**
 * Placeholder rows while a list loads: same block shape as the real rows, so the
 * page does not jump when the data arrives. Use it instead of a text «loading» line.
 */
export function ListSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={clsx('space-y-2 p-4', className)} aria-busy="true" aria-label="در حال بارگذاری">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-lg border border-nx-border/60 px-3 py-3 dark:border-nx-navy-border/60"
        >
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="ms-auto h-3 w-16" />
        </div>
      ))}
    </div>
  )
}

/**
 * A list that failed to load: says what went wrong and offers the same request
 * again. Use it for the first load of a page, where a toast alone leaves the
 * body empty and the reason lost.
 */
export function ErrorState({
  title = 'اطلاعات بارگذاری نشد',
  description,
  onRetry,
  retryLabel = 'تلاش دوباره',
  className,
}: {
  title?: ReactNode
  description?: ReactNode
  onRetry?: () => void
  retryLabel?: string
  className?: string
}) {
  return (
    <div
      role="alert"
      className={clsx(
        'flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-nx-danger-600/40 bg-nx-danger-50/40 px-6 py-10 text-center',
        'dark:border-nx-danger-600/50 dark:bg-nx-danger-950/20',
        className
      )}
    >
      <AlertTriangle className="h-8 w-8 text-nx-danger-600 dark:text-nx-danger-300" aria-hidden="true" />
      <h3 className="text-sm font-bold text-nx-navy dark:text-white">{title}</h3>
      {description ? (
        <p className="max-w-md text-xs leading-6 text-nx-muted dark:text-nx-mist">{description}</p>
      ) : null}
      {onRetry ? (
        <Button variant="secondary" size="sm" icon={RefreshCw} className="mt-2" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  )
}
