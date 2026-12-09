import { Moon, Sun } from 'lucide-react'
import { Button } from 'glisse'
import { useThemeStore } from '../store/themeStore'

export default function ThemeToggle({ className = '' }: { className?: string }) {
  const { dark, toggle } = useThemeStore()
  const label = dark ? 'روشن کردن حالت روشن' : 'تاریک کردن حالت تاریک'

  return (
    <Button
      size="md"
      aria-label={dark ? 'حالت روشن' : 'حالت تاریک'}
      title={label}
      aria-pressed={dark}
      onClick={toggle}
      className={className}
      icon={dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    />
  )
}
