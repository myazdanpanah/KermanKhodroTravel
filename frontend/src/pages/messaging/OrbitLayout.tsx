import MobileAppNavBar from '../../components/MobileAppNavBar'
import { useMessagingStore } from '../../store/messagingStore'
import MessagingPage from './MessagingPage'

export default function OrbitLayout() {
  const activeConversationId = useMessagingStore((s) => s.activeConversationId)

  return (
    <div
      className={`flex w-full flex-col overflow-hidden bg-slate-50 font-vazirmatn text-slate-800 dark:bg-nx-navy dark:text-white ${
        activeConversationId ? 'h-screen md:h-[calc(100vh-73px)]' : 'h-[calc(100vh-73px)]'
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
