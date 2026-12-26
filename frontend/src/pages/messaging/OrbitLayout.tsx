import { useEffect } from 'react'
import MobileAppNavBar from '../../components/MobileAppNavBar'
import { useMessagingStore } from '../../store/messagingStore'
import MessagingPage from './MessagingPage'

export default function OrbitLayout() {
  const activeConversationId = useMessagingStore((s) => s.activeConversationId)

  // On phones the composer sits at the bottom, so the iOS keyboard shrinks the
  // visual viewport and shifts the page. Track that viewport and keep the chat
  // pinned at the top, otherwise the chat header scrolls out of view.
  useEffect(() => {
    if (!activeConversationId) return
    const root = document.documentElement
    root.classList.add('nx-chat-open')
    const vv = window.visualViewport
    const syncViewport = () => {
      const height = vv ? Math.round(vv.height) : window.innerHeight
      if (height > 0) root.style.setProperty('--nx-vvh', `${height}px`)
      if (
        vv &&
        window.matchMedia('(max-width: 767px)').matches &&
        (vv.offsetTop > 0 || window.scrollY > 0)
      ) {
        window.scrollTo(0, 0)
      }
    }
    syncViewport()
    vv?.addEventListener('resize', syncViewport)
    vv?.addEventListener('scroll', syncViewport)
    window.addEventListener('focusin', syncViewport)
    return () => {
      vv?.removeEventListener('resize', syncViewport)
      vv?.removeEventListener('scroll', syncViewport)
      window.removeEventListener('focusin', syncViewport)
      root.classList.remove('nx-chat-open')
      root.style.removeProperty('--nx-vvh')
    }
  }, [activeConversationId])

  return (
    <div
      className={`flex w-full flex-col overflow-hidden bg-slate-50 font-vazirmatn text-slate-800 dark:bg-nx-navy dark:text-white ${
        activeConversationId
          ? 'nx-orbit-chat fixed inset-0 z-40 md:static md:inset-auto md:z-auto'
          : 'h-[calc(100dvh-var(--nx-header-h,73px))] md:h-[calc(100vh-73px)]'
      }`}
    >
      {/* Main Full-Screen Orbit Messaging View */}
      <main className="flex-1 overflow-hidden">
        <MessagingPage />
      </main>

      {/* Mobile Navigation Dock — displayed when in conversation list on mobile */}
      {!activeConversationId && <MobileAppNavBar />}
    </div>
  )
}
